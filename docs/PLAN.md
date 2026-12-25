# DETEL: plan and decisions

## Decided

- **For whom:** laser and plasma operators, and the press brake operator, on tablets at the machines.
- **Rail:** each machine has its own button and its own folder. An admin sets the folders.
- **The list** is text only: jobs with their sheets (21_1, 21_2), or drawing numbers. It folds away. Search by job, by part, by order.
- **What a sheet looks like comes from the NC program.** GNEZDO's job file (Settings → Machines → Folders → *Also write a job file*) adds part names,
  orders, repeats and the layout. Without it a plasma program has no part names.
- **Confirmations stay in DETEL's own database.** Nothing is written to GNEZDO, KOS or the machines' folders.
- **Another program under the same name starts again as waiting.** The program's content decides, not its date.
- A cut sheet stays in the list for 90 days, also when its program is taken out of the folder.
- **Press brake:** the same order as KOS: order, sklop, drawing; below a drawing those of its sub-assemblies.
- **3D models** are STEP files in the order's RISBE folder with the number of the drawing. Those that fit no drawing (often the whole assembly) can be opened
  from every drawing of the order.
- **Measuring** never guesses a scale: a view that does not say it asks for one known dimension.
- The nest report has no cutting times: neither the program nor the job file has them.

## Open questions

- Should DETEL tell GNEZDO that a sheet is cut? GNEZDO's API for other apps only reads today.
- Should SOVA read from DETEL what is cut and what has to be cut again?
- Should the press brake operator confirm a drawing as bent?
- Who gets the reports of unusable parts, and how do those parts get back into nesting?
- What happens with a program after its sheet is cut: does it stay in the folder?
