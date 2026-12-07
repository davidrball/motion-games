# Motion Games

Webcam motion games for the living-room TV. The laptop's webcam watches the
player, and Google's MediaPipe pose tracking (running locally in the browser,
nothing is uploaded) turns their body into the controller.

## Play (Windows)

1. Install [Python 3](https://www.python.org/downloads/) if you don't have it.
2. Clone this repo somewhere on the Windows side (not inside WSL, since the
   browser and webcam live on Windows), e.g. `git clone https://github.com/davidrball/motion-games`.
3. Plug the laptop into the TV, set the display to **duplicate**, and point the
   webcam at the play area.
4. Double-click **`play.bat`**. It starts a small local server and opens the game
   in your default browser (Chrome or Edge work best).
5. Press **Start**, allow the camera, and stand 6 to 12 feet back.

On Mac/Linux run `python3 serve.py` instead.

## Keys (for grown-ups)

| Key | What it does |
| --- | --- |
| Space / Enter | Start |
| F | Fullscreen on/off |
| D | Info panel: tracking speed, model, camera picker |
| S | Skeleton on/off |
| M | Switch pose model between `full` (more accurate) and `lite` (faster) |

Add `?debug` to the URL to open the info panel automatically.

## Tips

- **Light the player from the front.** A bright window behind them makes tracking jumpy.
- Check the info panel: 25 to 30 fps tracking feels great. If it's below about 20, press **M** to try the `lite` model.
- If the browser blocked the camera, click the camera icon in the address bar and allow it.

## How it's built

Plain JavaScript modules, no build step. Everything needed is in the repo, so it works offline.

- `src/pose.js`: webcam + MediaPipe Pose Landmarker, One Euro smoothing, mirrored coordinates, hand "cursors"
- `src/stage.js`: full-screen canvas that draws the mirrored camera and maps pose points to the screen
- `src/main.js`: the body-check screen (skeleton, glowing hands with trails, "step back" coaching)
- `vendor/mediapipe/`: `@mediapipe/tasks-vision` 1.3.0 (Apache 2.0)
- `models/`: MediaPipe pose landmarker models (`full` and `lite`)
- `serve.py` / `play.bat`: tiny local server (the camera needs `localhost`)

## Roadmap

1. ✅ Camera and skeleton foundation
2. Fruit slicing game for little kids (big, slow fruit, no way to lose)
3. Picture menu (hover a hand to pick) and a goalkeeper game
4. Bowling, tennis, more
