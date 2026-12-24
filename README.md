# Evade Game

A fast-paced arcade survival game where your goal is simple: **dodge incoming obstacles, stay alive as long as possible, and beat your high score.**

Play it live here: [ https://evade-game.onrender.com ]

---

## Features

- **Simple, responsive controls** — smooth movement for dodging obstacles.
- **Progressive difficulty** — speed and obstacle frequency ramp up the longer you survive.
- **Score tracking** — real-time score counter to track your best runs.
- **Lightweight & browser-ready** — runs directly in any modern web browser with no downloads required.

---

## Getting Started (Local Development)

1. **Clone the repository**
   ```bash
   git clone [https://github.com/tejasraghav602/Evade-game.git](https://github.com/tejasraghav602/Evade-game.git)
   cd Evade-game
2. Run locally

If it's a static site (HTML/CSS/JS): Open index.html directly in your browser, or use an extension like VS Code Live Server.

If it uses Node.js:

Bash
npm install
npm start
If it uses Python (Flask/FastAPI):

Bash
pip install -r requirements.txt
python app.py
Deploying & Running on Render.com
Render makes it easy to host Evade Game directly from this GitHub repository with automatic deploys on every push to main.

Option A: Static Site (HTML / CSS / JS or Vite/React frontend)
Use this if the game runs entirely in the browser with no backend server.

Log in to Render.com and click New + → Static Site.

Connect your GitHub account and select tejasraghav602/Evade-game.

Configure the service settings:

Name: evade-game

Branch: main

Build Command: (leave blank for plain HTML/CSS/JS, or npm install && npm run build for a bundled frontend)

Publish Directory: . (for plain HTML in the root folder, or dist / build if using a bundler)

Click Create Static Site. Render will deploy the game and give you a live https://evade-game.onrender.com URL.

Contributing
Contributions, bug reports, and feature ideas are welcome! Feel free to open an issue or submit a pull request.

License
This project is open source and available under the MIT License.
