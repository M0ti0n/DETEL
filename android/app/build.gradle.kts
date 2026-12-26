plugins { id("com.android.application") }

android {
    namespace = "io.github.m0ti0n.detel"
    compileSdk = 37
    defaultConfig {
        applicationId = "io.github.m0ti0n.detel"   // never changes: Android would take it for another app
        minSdk = 29
        // Not 37: from there Android asks the user whether the app may reach the local network, and DETEL is nowhere else
        targetSdk = 36
        // The app's own version, not DETEL's. Both go up with every release: Android installs no older versionCode over a newer one
        versionCode = 1
        versionName = "0.1.0"
    }
    // The key never comes from the repository. Without it the release APK stays unsigned and cannot be installed
    val key = System.getenv("ANDROID_KEYSTORE")
    if (!key.isNullOrEmpty()) signingConfigs.create("release") {
        storeFile = file(key)
        storePassword = System.getenv("ANDROID_KEYSTORE_PASSWORD")
        keyAlias = System.getenv("ANDROID_KEY_ALIAS")
        keyPassword = System.getenv("ANDROID_KEY_PASSWORD")
    }
    buildTypes {
        release {
            isMinifyEnabled = false   // small as it is, and what is released is what was tested
            signingConfig = signingConfigs.findByName("release")
        }
    }
    buildFeatures { buildConfig = true }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    lint {
        abortOnError = true
        warningsAsErrors = false
        textReport = true
        // newer versions are looked up by hand, see README.md; targetSdk is explained above
        disable += listOf("GradleDependency", "AndroidGradlePluginVersion", "NewerVersionAvailable", "OldTargetApi")
    }
}

dependencies {
    // Full screen, and the keyboard over a full screen page, in one way from Android 10 to today
    implementation("androidx.core:core:1.19.1")
    testImplementation("junit:junit:4.13.2")
}
