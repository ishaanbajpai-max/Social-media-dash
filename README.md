# How to Use Your CMO Dashboard

Congratulations! Your dashboard files have been created. I've designed this so you don't need any complex software or a terminal.

## Step 1: Open the Dashboard
1. Open your computer's file explorer (Finder on Mac).
2. Navigate to the `/Users/ishaanbajpai/Social Media dash` folder.
3. You will see three files: `index.html`, `style.css`, and `script.js`.
4. **Double-click on `index.html`**. 
5. It should automatically open in your default web browser (like Chrome or Safari) and display your beautiful new dashboard!

> [!TIP]
> Right now, the dashboard is displaying *mock* data so you can see what it looks like. Let's move on to connecting your actual Google Sheet.

## Step 2: Prepare Your Google Sheet
1. Open Google Sheets in your browser.
2. Ensure you have your data structured cleanly.
3. Click **File > Share > Publish to web**.
4. In the popup window, change "Entire Document" to the specific sheet tab you want to export (e.g., `Dashboard_Master`).
5. Change "Web page" to **"Comma-separated values (.csv)"**.
6. Click **Publish** and copy the link it generates.

## Step 3: Connect the Sheet to the Dashboard
1. Open the `script.js` file in a text editor (like TextEdit, VS Code, or Notes).
2. At the very top of the file, you will see a line that says:
   `const GOOGLE_SHEETS_CSV_URL = "..."`
3. Replace the fake link with the real CSV link you copied in Step 2.
4. Save the file.
5. Go back to your web browser and refresh the dashboard page.

> [!NOTE]
> Currently, the `script.js` uses mock data functions. When you are ready and have your Google Sheets CSV link, tell me, and I will write the final `PapaParse` code in `script.js` to read your exact columns!
