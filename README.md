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
6. Pick a game from the picture menu by holding a hand over it. In each game, hold a hand on 🏠 to go back.

## Games

- **Fruit Splat** (key `1`): big, slow fruit get tossed up; touch them with either hand to slice them. No bombs, no lives, no way to lose. Slice the watermelon to start and to play again. The best score is remembered.
- **Goalie** (key `2`): friendly animals kick soccer balls at you. A glowing ring shows where each ball is going; put a hand there to make a save. Misses just shake the net.
- **Bubbles** (key `3`): bubbles float up from the floor; pop them with any part of your body (hands, head, elbows, knees, feet). Some have little creatures inside that float away when you set them free.
- **Jump** (key `4`): logs roll in along the ground (jump!) and birds fly in at head height (duck!). A big "JUMP!" or "DUCK!" and a sound warn about a second before each one arrives. The game learns how tall you are while you stand normally, so stand still for a moment at the start. Needs your whole body in view.
- **Body check** (key `0`): the camera with a skeleton overlay, for setting up the room.

On Mac/Linux run `python3 serve.py` instead.

## Two players

Hold a hand on the 👤 button at the top right of the menu (or press **P**) to switch to two players. Player 1 has pink and yellow hands and player 2 has blue and green. Everyone's hands count in every game, the goalie animals aim at either player, and Jump watches both of you. Scores are shared ("Together you ...").

## Action photos

During each round the game grabs a few snapshots at exciting moments (a slice, a save, a pop, a jump). At the end it shows one as a polaroid and saves it as a JPEG to the `photos` folder next to `play.bat`.

## Keys (for grown-ups)

| Key | What it does |
| --- | --- |
| Space / Enter | Start |
| H / Esc | Picture menu |
| 1 | Fruit Splat |
| 2 | Goalie |
| 3 | Bubbles |
| 4 | Jump |
| P | Switch between 1 and 2 players |
| 0 | Body check (skeleton view) |
| R | Start a new round right away |
| F | Fullscreen on/off |
| D | Info panel: tracking speed, model, camera picker |
| S | Skeleton on/off (faint skeleton in Fruit Splat) |
| M | Switch pose model between `full` (more accurate) and `lite` (faster) |

Add `?debug` to the URL to open the info panel automatically, or `?round=30` to change the round length in seconds.

## Tips

- **Light the player from the front.** A bright window behind them makes tracking jumpy.
- Check the info panel: 25 to 30 fps tracking feels great. If it's below about 20, press **M** to try the `lite` model.
- If the browser blocked the camera, click the camera icon in the address bar and allow it.

## How it's built

Plain JavaScript modules, no build step. Everything needed is in the repo, so it works offline.

- `src/pose.js`: webcam + MediaPipe Pose Landmarker, One Euro smoothing, mirrored coordinates, hand "cursors"
- `src/stage.js`: full-screen canvas that draws the mirrored camera and maps pose points to the screen
- `src/main.js`: app shell (start screen, frame loop, keys, switching between games)
- `src/hands.js`: hand trails and the swipe segments games use for hit tests
- `src/audio.js`: synthesized sound effects (no audio files)
- `src/coach.js`: "step back" / "move to the middle" prompts
- `src/ui.js`: shared drawing helpers and the hold-to-press button
- `src/scenes/menu.js`: picture menu
- `src/scenes/fruit.js`: Fruit Splat
- `src/scenes/goalie.js`: Goalie
- `src/scenes/bubbles.js`: Bubbles
- `src/scenes/jump.js`: Jump & Duck
- `src/photo.js`: action photos and the end-of-round screen
- `src/scenes/bodycheck.js`: skeleton view
- `vendor/mediapipe/`: `@mediapipe/tasks-vision` 1.3.0 (Apache 2.0)
- `models/`: MediaPipe pose landmarker models (`full` and `lite`)
- `serve.py` / `play.bat`: tiny local server (the camera needs `localhost`); also saves photos to `photos/`

## Roadmap

1. ✅ Camera and skeleton foundation
2. ✅ Fruit Splat: fruit slicing for little kids (big, slow fruit, no way to lose)
3. ✅ Picture menu (hold a hand to pick) and Goalie
4. ✅ Bubbles, Jump & Duck, two players, action photos
5. Bowling, tennis, more
