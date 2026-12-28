using System.Reflection;
using System.Text.Json;
using Microsoft.AspNetCore.HttpOverrides;
using Microsoft.AspNetCore.ResponseCompression;
using Npgsql;

namespace Detel.Api;

public static class Program
{
    public static string Version { get; } = typeof(Program).Assembly.GetCustomAttribute<AssemblyInformationalVersionAttribute>()?.InformationalVersion.Split('+')[0] ?? "0";

    public static Work.Who Who(this HttpContext x) => new(Auth.Id(x.User), x.User.Identity?.Name ?? "?");

    public static async Task Main(string[] args)
    {
        // the installed server keeps its web pages beside the program
        var b = WebApplication.CreateBuilder(new WebApplicationOptions { Args = args, ContentRootPath = AppContext.BaseDirectory });
        if (Environment.GetEnvironmentVariable("DETEL_CONFIG") is { Length: > 0 } cfg) b.Configuration.AddJsonFile(cfg, optional: false);
        var cs = b.Configuration.GetConnectionString("Detel") ?? throw new InvalidOperationException("No database: set ConnectionStrings:Detel (config.json).");
        var tz = b.Configuration["Detel:TimeZone"] is { Length: > 0 } t ? t : "Europe/Ljubljana";
        var ds = new NpgsqlDataSourceBuilder(new NpgsqlConnectionStringBuilder(cs) { Timezone = tz, ApplicationName = "DETEL" }.ConnectionString).Build();
        b.Services.AddSingleton(ds);
        b.Services.AddSingleton<Live>();
        b.Services.AddSingleton<Work>();
        b.Services.AddSingleton<Drawings>();
        b.Services.AddSingleton<Programs>();
        b.Services.AddHostedService(s => s.GetRequiredService<Programs>());
        b.Services.AddSingleton<Kos>();
        b.Services.AddHostedService(s => s.GetRequiredService<Kos>());
        b.Services.AddSingleton<Gnezdo>();
        b.Services.AddHostedService(s => s.GetRequiredService<Gnezdo>());
        b.Services.AddSingleton<Share>();
        b.Services.AddSingleton<Sokol>();
        // KOS answers as HTTP/1.0 and hangs up after every answer without saying so: a reused connection fails about one call
        // in five, so each call gets a connection of its own. It is on the company network: never through a proxy.
        b.Services.AddHttpClient("kos", h => h.Timeout = TimeSpan.FromSeconds(30))
            .ConfigurePrimaryHttpMessageHandler(() => new SocketsHttpHandler { PooledConnectionLifetime = TimeSpan.Zero, UseProxy = false, AllowAutoRedirect = false });
        b.Services.AddHttpClient("gnezdo", h => h.Timeout = TimeSpan.FromSeconds(20)).ConfigurePrimaryHttpMessageHandler(() => new SocketsHttpHandler { UseProxy = false, AllowAutoRedirect = false });
        b.Services.AddHttpClient("sokol", h => h.Timeout = TimeSpan.FromSeconds(8)).ConfigurePrimaryHttpMessageHandler(() => new SocketsHttpHandler { UseProxy = false, AllowAutoRedirect = false, ConnectTimeout = TimeSpan.FromSeconds(4) });
        b.Services.AddResponseCompression(o => { o.EnableForHttps = true; o.MimeTypes = ["application/json", "text/html", "text/css", "text/javascript", "image/svg+xml", "model/step", "text/plain"]; });
        b.WebHost.ConfigureKestrel(k => { k.AddServerHeader = false; k.Limits.MaxRequestBodySize = 1024 * 1024; });
        b.AddDetelAuth(b.Configuration["Detel:DataDir"] is { Length: > 0 } d ? d : Path.Combine(AppContext.BaseDirectory, "data"));

        var app = b.Build();
        var log = app.Services.GetRequiredService<ILoggerFactory>().CreateLogger("Detel");
        await WaitForDatabase(ds, log);
        await Db.MigrateAsync(ds, log);
        await Auth.EnsureAdminAsync(ds);

        // Behind Caddy (https.sh) every request comes from this server; the address of the computer comes in a header, believed only
        // from here. The scheme is left alone on purpose: http stays usable, and a cookie marked for https only would end that.
        app.UseForwardedHeaders(new ForwardedHeadersOptions { ForwardedHeaders = ForwardedHeaders.XForwardedFor });
        app.UseResponseCompression();
        app.Use(async (x, next) =>
        {
            x.Response.Headers.XContentTypeOptions = "nosniff";
            x.Response.Headers.XFrameOptions = "DENY";
            x.Response.Headers["Referrer-Policy"] = "same-origin";
            x.Response.Headers.ContentSecurityPolicy = "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'";
            try { await next(x); }
            catch (Refused r) when (!x.Response.HasStarted) { await Error(x, r.Status, r.Code, r.Args); }
            catch (BadHttpRequestException e) when (!x.Response.HasStarted) { await Error(x, e.StatusCode, "badRequest", null); }
            catch (OperationCanceledException) when (x.RequestAborted.IsCancellationRequested) { }
            catch (NpgsqlException e) when (!x.Response.HasStarted) { log.LogError(e, "Database: {Path}", x.Request.Path); await Error(x, 503, "database", null); }
        });
        app.UseDefaultFiles();
        var types = new Microsoft.AspNetCore.StaticFiles.FileExtensionContentTypeProvider();
        foreach (var e in new[] { ".bcmap", ".pfb", ".icc" }) types.Mappings[e] = "application/octet-stream";   // fonts of PDF drawings
        types.Mappings[".mjs"] = "text/javascript";
        types.Mappings[".webmanifest"] = "application/manifest+json";
        app.UseStaticFiles(new StaticFileOptions
        {
            ContentTypeProvider = types,
            // the built files have a hash in their names; the page itself is always asked for again
            OnPrepareResponse = f => f.Context.Response.Headers.CacheControl = f.Context.Request.Path.StartsWithSegments("/assets") ? "public, max-age=31536000, immutable" : "no-cache",
        });
        app.UseAuthentication();
        app.Use((x, next) => x.Request.Path.StartsWithSegments("/api") && !x.Request.Path.StartsWithSegments("/api/v1") && x.User.Identity?.IsAuthenticated != true
            && x.Request.Path != "/api/health" && x.Request.Path != "/api/auth/state" && x.Request.Path != "/api/auth/signin"
            ? throw new Refused("signInFirst", null, 401) : next(x));

        app.MapGet("/api/health", async (NpgsqlDataSource p) =>
        {
            await using var c = await p.OpenConnectionAsync();
            return Results.Ok(new { ok = await c.One<int>("SELECT 1") == 1, version = Version });
        });
        app.MapAuth();
        Machines.MapMachines(app);
        Work.MapWork(app);
        Turn.MapTurn(app);
        Kos.MapKos(app);
        Bend.MapBend(app);
        Gnezdo.MapGnezdo(app);
        Share.MapShare(app);
        Drawings.MapDrawings(app);
        Sokol.MapSokol(app);
        Admin.MapAdmin(app);
        // a call with something other than JSON ends here too: a form of another site, for example
        app.Map("/api/{**rest}", (HttpContext x) => { throw x.Request.ContentType is not null && !x.Request.HasJsonContentType() ? new Refused("badRequest", null, 415) : new Refused("notFound", null, 404); });
        app.MapFallbackToFile("index.html");
        // sheets whose calculated time is over
        _ = Task.Run(async () =>
        {
            var work = app.Services.GetRequiredService<Work>();
            using var every = new PeriodicTimer(TimeSpan.FromSeconds(15));
            while (await every.WaitForNextTickAsync(app.Lifetime.ApplicationStopping))
                try { await work.Ripe(); } catch (Exception e) { log.LogWarning(e, "The sheets whose time is over could not be read"); }
        });
        await app.RunAsync();
    }

    private static Task Error(HttpContext x, int status, string code, object? args)
    {
        x.Response.StatusCode = status;
        return x.Response.WriteAsJsonAsync(new { code, args });
    }

    /// <summary>After a power cut the database may start later than DETEL.</summary>
    private static async Task WaitForDatabase(NpgsqlDataSource ds, ILogger log)
    {
        for (var i = 0; ; i++)
        {
            try { await using var c = await ds.OpenConnectionAsync(); return; }
            catch (NpgsqlException e) when (i < 30 && e is not PostgresException { SqlState: PostgresErrorCodes.InvalidPassword or PostgresErrorCodes.InvalidCatalogName })
            {
                if (i % 5 == 0) log.LogWarning("The database does not answer yet: {Message}", e.Message);
                await Task.Delay(2000);
            }
        }
    }
}
