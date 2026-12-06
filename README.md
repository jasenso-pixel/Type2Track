# Type2Track

Carb-first food logging for people managing Type 2 diabetes.

## Files
- `index.html` – page structure (screens, nav, sheets)
- `styles.css` – all styling
- `app.js` – all app logic

## Run it
Double-click `index.html` to open it in Chrome. Everything works except the camera on some browsers.
For the camera on a phone, the app must be served over **https**. Easiest options:
- **Netlify Drop:** go to app.netlify.com/drop and drag this folder in. You get a link in seconds.
- **GitHub Pages:** push these files to a repo, then Settings → Pages → deploy from main.

## What's real
| Feature | How it works |
|---|---|
| Food search | Built-in quick foods + USDA FoodData Central API |
| Barcode scan | Phone/laptop camera (BarcodeDetector or ZXing) → Open Food Facts product database |
| Photo logging | Google Gemini (free key) or Claude (paid key) in Settings; demo estimate without a key |
| Splash + sign in | For show only: any email works, or tap Apple/Google |
| Carb budget | Daily carb goal split into per-meal budgets, with animated rings |
| Carb impact | Low / medium / high tag based on net carbs (carbs minus fiber) |
| One-tap usuals | One card per meal; learns the food you log most for each |
| Trends | Calculated from your logs: goal days by week, carbs by meal, top carb foods, swap tips |
| Glucose | Manual entry from your meter |
| Doctor report | 4-week summary → Print / Save as PDF, or Download CSV |
| Reminders | Browser notifications at set times if a meal isn't logged (while the app is open) |
| Dark mode | Moon button on Home, or Settings → Theme (Auto / Light / Dark) |
| Desktop use | Mouse wheel or click-and-drag to scroll; arrows for the one-tap usuals |
| Peer Chat | Works, but posts are saved on this device only (a real version needs a server) |

Data is saved in the browser (localStorage). Settings → "Load 4 weeks of sample history" fills Trends for a demo.

## Keys
- USDA: free at https://fdc.nal.usda.gov/api-key-signup. Without one, DEMO_KEY allows only a few searches per hour.
- Gemini (photo logging, free): aistudio.google.com → Get API key. Paste it in Settings.
- Anthropic (photo logging, paid alternative): from console.anthropic.com. It's stored only in your browser. Fine for a class demo; a real app would call the AI from a server so the key isn't in the browser.

Nutrition values are approximate and not medical advice.
