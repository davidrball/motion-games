# Wiggle Woods

(The project is still called Motion Games on GitHub.) Webcam motion games for the living-room TV. The laptop's webcam watches the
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
6. Pick a game by holding a hand over it. The menu starts with three big buttons, **Learning**, **Fun** and **Sports**; hold one to see its games, and hold ⬅️ Back (top left) to go back. Everything sits up high or out at the sides, so standing still with your arms down doesn't press anything. After a game, Quit brings you back to the same group. Grown-ups: **Esc** or **Backspace** on the menu goes back to the three groups. In every game, hold a hand on the 🏠 Quit button at the top left for about two seconds (anywhere between the button and the corner counts) to go back to the menu.

## Games

- **Fruit Splat** (key `1`): big, slow fruit get tossed up; touch them with either hand to slice them. No bombs, no lives, no way to lose. Twice a round the raccoon floats by in a stolen watermelon: tickle her with a hand and it bursts into more fruit. Slice the watermelon to start and to play again. The best score is remembered.
- **Goalie** (key `2`): friendly animals kick soccer balls at you. A glowing ring shows where each ball is going; put a hand there to make a save. Misses just shake the net. Every third kick is the raccoon's trick shot (banana, zigzag or loop the loop); the ring always shows where it ends up.
- **Bubbles** (key `3`): bubbles float up from the floor; pop them with any part of your body (hands, head, elbows, knees, feet). Some have little creatures inside that float away when you set them free.
- **Fox Run** (key `4`): a little fox runs down a forest path into the screen and your body steers it. Jump over logs, duck under low leafy branches, and lean or step left and right to dodge mushrooms and grab stars. Every obstacle is announced early ("JUMP!", "DUCK!", "MOVE!") and misses are just a bonk. A small mirror picture of the camera sits in the corner. It starts from where you stood in the setup box, and keeps learning "the middle" and your normal height while you wait to start. Needs your whole body in view.
- **Spell It** (key `5`): a picture (a cat, a bus, a frog...) with its word underneath in dashed outline letters. Letter tiles sit around the edges; rest a hand on one to pick it up, carry it to the matching outline and it snaps in. Wrong letters wiggle and go back. The game talks: it asks "Can you spell cat?", says each letter as you pick it up, and spells the word out loud at the end. Five words per round, 2 to 4 letters each. Grown-ups: **N** skips a word (also in Numbers and Sounds).
- **Numbers** (key `6`): an addition problem shown with pictures to count ("2 fish + 1 fish = ?"). Carry the right number from the edges to the ? box; the pictures then bounce one by one while the game counts out loud. Five problems per round; sums start up to 5 and go up to 10.
- **Sounds** (key `7`): a big letter and "What starts with B? Buh, buh." Picture cards sit around the edges; carry the one that starts with that sound to the letter. It says each picture's name when picked up, and explains wrong ones ("Cat starts with C. Try another one!"). Six per round.
- **Bowling** (key `8`): stand where you want to aim (the ball follows you left and right), then swing an arm up fast to roll it. A harder swing rolls it faster and scatters more pins, and a really hard one sets the ball on fire; a gentle swing still works. Bumpers are always on, the ball and pins are big, and there are five frames of two rolls. With two players you take turns, one frame each. Grown-ups: **T** rolls the ball for testing (gentle, then strong, then super).
- **Balloon** (key `9`): balloon tennis. A slow, floaty balloon drifts down; bop it back up with your hands (or your head!). Every bop counts, and every 10 in a row gets a cheer. A hard swat sends it zooming into the ceiling. If it touches the floor it just bounces and the streak starts again. Two players get two balloons.
- **Tennis** (key `E`): rally with the fox. He hits the ball over the net, it bounces, and a swing of either arm hits it back; the ring around the target turns green when it's time to swing. Once the ball has bounced, any swing counts, with either hand and on either side, and simply holding the racket in the way works too. The first ball of a round, and the next one after two misses, hangs in the air and waits for the swing. Each hit in a row makes the ball a little quicker, and every five in a row wins a sillier racket (rubber chicken, floppy fish, pool noodle, magic wand). A miss just starts the count again. Harder swings hit harder. Two players take turns to hit. Grown-ups: **T** hits the next ball for testing (strong, then super, then gentle), and with the **D** panel open the speed of the last swing shows on the right.
- **Freeze Dance** (key `Z`): music plays and you dance; when it stops, FREEZE! The game checks that you hold still for about three seconds, then gives a star (or a giggly "Wiggly!"). Six freezes per round, and with two players each of you is checked. If it's too strict or too easy, add `?still=1.5` (easier) or `?still=0.8` (stricter) to the URL; press **D** during the game to see everyone's wiggle number.
- **Fox Flight** (key `A`): fly the fox's little plane anywhere over a 3D island, with your arms as the wings. Hold them out and tilt to turn; raise or lower both to climb or dive. Golden rings and stars always lead on from wherever the plane is, and a big arrow points to the next one, so there's no getting lost. **Thermals** (glowing yellow columns with birds in them) carry the plane up to the stars by the clouds; **rainstorms** push it down. The strip on the left shows how high you are. The raccoon also flies ahead in her own plane trailing a **rainbow**: flying along it speeds you up, more the longer you stay on, until rainbows stream off your own wings. Catch her for five stars and a silly loop. She sometimes drifts down on a parachute with a rainbow streamer too; fly into her for three stars and a burst of speed. There's no crashing: the plane skims over the ground, and out at sea the wind turns it back. With your arms down it flies straight. Rounds are 90 seconds. Two players get a plane and half the screen each. Grown-ups: the arrow keys fly the plane for testing.
- **Scuba** (key `U`): dive on a 3D reef by swimming with your own arms. Any strokes push the fox along (breaststroke, front crawl, doggy paddle) and more of them go faster; leaning or stepping to the side turns; both arms held up swims up, and both arms down low sinks. The fox's arms copy yours. He always drifts a little and turns gently towards the next thing by himself, so nobody gets stuck, and trails of gold coins lead on from wherever he is. **Treasure chests** have something daft inside, which he wears on his head. A giant **pug-fish** holds his breath, then burps you away in a bubble; a ticklish **octopus** squirts rainbow ink at the screen; a **whale** swallows you and blows you out of the top into the sky; **jellyfish** are trampolines. Rounds are two minutes. Two players get a fox and half the screen each. Grown-ups: the arrow keys steer and **T** swims for testing, and with the **D** panel open the swimming numbers show on the right.
- **Jungle** (key `W`): an obstacle course the fox runs into the screen, seen from behind. He runs by himself; the player does the rest. On the forest path, **jump** over logs, **duck** under branches and **lean** round the mushrooms. Over the gorge, **grab the vines with one arm and then the other**: a glowing ring shows the next one, and it says which arm. At the cliff, **jump off** (and throw your arms up on the way down for a super dive) into the river, then **swim** with both arms, leaning past the crocodiles and through the rubber rings. An elephant squirts him back up to the top, and round it goes again, with the light changing each lap. There's no way to lose: bumps only slow him down, the wrong arm is let through the second time, and hanging on a vine too long drops him on a **hippo**, an **elephant** or a **toad**, who bounces him further along. Some vines aren't vines (a ticklish snake, a monkey's tail). Two players race side by side. For trying it with keys: arrows lean, jump and duck, and `T` grabs or swims.
- **Playground** (key `Y`): an obstacle course seen from behind the fox, who does what the player does. **Run** (lean for stars, jump the foam logs; running on the spot goes faster), **duck** through the caterpillar tunnel, **climb the ladder** by reaching up with one arm and then the other, **jump** on the slide, lean from side to side and put both arms up for "wheee", SPLASH into the ball pit, go along the **monkey bars** one arm at a time, **jump** on the trampolines for somersaults, and hold your **arms out** along the balance beam over the crocodiles. Then round again, for two minutes. If a move doesn't come he manages slowly by himself, so nobody gets stuck. Two players get a fox and half the screen each. Grown-ups: the arrow keys lean, jump and duck, and **T** does whatever move is needed next. With the **D** panel open, what the game thinks the player is doing shows on the right.
- **Golf** (key `O`): three silly 3D courses of three holes each. Stand like a golfer (side-on or facing the TV, right- or left-handed), hands together, and swing: a harder swing makes a bigger drive. The camera chases the ball and the next shot is played from where it lands; on the green a small swing putts. Every shot is aimed for you, and stepping to the side turns it a little. Any swing gets nearer the hole, water gives the ball back on the far side, the hole is extra big and the third putt always drops. **Clubs** are down the left side: hold a hand on one to pick it (golf club, rubber chicken, floppy fish, pool noodle, magic wand), and each does something different to the ball. **Sunny Woods** has cows, a giant duck and a volcano; **Far Out** has a donut to fly through, a hungry dinosaur and aliens on the moon; **Pugzilla!** has giant pugs that blast the ball down the fairway with laser eyes and fire breath. Two players take turns with a ball each. Grown-ups: **T** hits a test shot (middling, super, gentle), **N** skips the fly-over or the hole, **Q** changes club, and the left and right arrows turn the aim. With the **D** panel open, the speed of the last swing shows on the right.
- **Hockey** (key `J`): a breakaway, just you and the goalie. **Rock from side to side like a skater** to go faster (leaning and bending your knees count too), stand a bit to one side to steer, and **swing an arm to shoot**, from anywhere on the ice. Pick up stars on the way, burst through snowmen, bump penguins and ride the speed arrows. Five goalies take their turns: Penguin Pete, the raccoon, an octopus, Pugzilla (he fills the whole goal) and the Runaway Goal, which the raccoon drives from side to side. Every shot goes at the net by itself. A saved puck comes straight back, the third shot always goes in, and a super-hard shot knocks the goalie into the net. The fox always glides along a little, so nobody gets stuck. Fewer shots and long shots earn more stars, and every turn has a different stick. Two players take turns, three goalies each. Grown-ups: the up arrow skates, left and right steer, **T** shoots (middling, super, gentle) and **N** skips ahead. With the **D** panel open, the skating pace and the speed of the last shot show on the right.
- **Boxing test** (key `X`, not on the menu): an experiment, not a game yet. It asks for 10 punches at the TV and 10 other moves (waving, hands up, standing still, stepping closer), and scores three ways of spotting a punch: the tracker's own **depth** guess, **hand speed** (what the other games use) and **arm shape** (an arm pointing at the camera looks short). The scores show at the end, and the body positions, never pictures, are saved in the `punchtests` folder next to `play.bat` so the detectors can be tuned on them.
- **Yoga** (key `Q`, under Sports): a calm, voice-led **Sun Salutation A** for one player. Put a mat **side-on to the TV** and stand back far enough that your whole body fits in the picture lying down as well as standing. A voice calls every pose and breath, so you don't need to see the screen in downward dog; the screen shows a figure doing it, a sun that swells and sinks with the breath, and the whole flow along the bottom. Three rounds, with a slower, more fully explained first one, and five breaths in each downward dog. The flow keeps its own time and never waits for the camera. The sun glows when you're in the pose, and now and then there's one gentle cue ("Press your hips up and back"). Add `?breath=5` to the address for slower breathing (seconds for half a breath, normally 4.5), `?rounds=5` for more rounds or `?dog=3` for shorter downward dogs. Grown-ups: **N** skips to the next pose, **R** starts again, and with the **D** panel open you can see which pose the camera thinks you're in and how often it agreed.
- **Body check** (key `0`): the camera with a skeleton overlay, for setting up the room.

On Mac/Linux run `python3 serve.py` instead.

## The fox and the raccoon

Two characters run through the whole game. The **fox** (Dad) is the helper: he greets you on the menu, cheers beside the goal, stars in Fox Run and celebrates at the end of every round. The **raccoon** (Mom) is the rascal: she tugs a letter off the logo, swipes game pictures on the menu (touch her to make her put them back), and pulls a prank in every game. Pranks are announced out loud, go away by themselves after a few seconds, and never cost points.

| Game | Her prank | How to foil it |
| --- | --- | --- |
| Fruit Splat | Floats off in a stolen watermelon | Tickle her; it bursts into more fruit |
| Goalie | Every third kick is a trick shot | Block it at the ring |
| Bubbles | Rides up in a giant bubble | Touch it three times; it pops into lots of little ones |
| Fox Run | Runs ahead with the stars, dropping them | Follow her for the stars, then catch her for three more |
| Fox Flight | Lands on a wing and makes the plane lean | Wiggle your arms; she floats off on a parachute and leaves a trail of stars |
| Bowling | Dances in front of the pins (frames 2 and 4) | Bowl her over and all the pins go down |
| Scuba | Makes off with the coins in a leaky submarine (twice a round) | Swim after her; it leaks until you can catch her |
| Jungle | Boots him off the cliff if he dithers | Jump off first |
| Playground | Whizzes down the slide on a tea tray (twice a round) | Lean to line up behind her as she slows down |
| Golf | Runs off with the ball (once a round) | Swing, and she drops it nearer the hole |
| Hockey | Plays in goal, then drives the goal away | Shoot! |
| Balloon | Dangles from the balloon's string | Bop the balloon three times |
| Tennis | Throws a tomato, a cake or a watermelon instead of the ball (twice a round) | Hit it back at her: SPLAT! |
| Freeze Dance | Pulls faces in every second freeze | Don't laugh! |
| Spell It, Numbers, Sounds | Hugs one of the tiles, picked at random (twice a round) | Tickle her and she gives it back |

They're drawn in code (`src/cast.js`), with poses and moods, so a new prank needs no new art. The game's name, font and outline color live in `src/theme.js`; the name is also in `index.html`.

## How to play, from the fox

While a game waits to start, the fox stands on the left acting out the move, with a few words in a speech bubble and one spoken sentence. Nothing has to be waited for: the start button works straight away. The lines and demos are in `src/howto.js`.

## Step into the box

The first time you pick a game, a dashed box appears on the camera picture. Stand in it, head to feet, and hold still for a moment; the bar along the bottom fills up and it says "Got you!". The game talks the player through it ("Step back so I can see your feet!", "Step this way"). This does three things:

- **Locks onto the player**, so someone walking through behind (or in front) is ignored. The game keeps following the kid it saw in the box, by where they are and how big they look. If the player leaves, nobody else takes over for a few seconds, and a much bigger person (a grown-up) isn't picked up for about 10 seconds.
- **Checks the whole body is in view**, which Fox Run needs.
- **Measures the player standing still**, which the reach zone and Fox Run start from instead of guessing.

It doesn't come back every game, only when the player has been out of view for a while or you switch between 1 and 2 players. With two players there are two boxes, one each. Grown-ups: **C** redoes it, **N** skips it, and **L** turns lock-on (and the box) off entirely, back to "follow the closest person". Lock-on makes the tracker look for one extra person, which costs a little speed; the D panel shows the frame rate if you want to compare.

## Reach zone

Hands are mapped relative to each player's own body, not straight from the camera picture. Near the body the glowing hand sits right on your hand; further out, movement gets a gentle boost (up to 1.6x) so you can reach a bit further than your real arm. For the far edges you still step that way. It works the same at 6 or 12 feet and for small and big players. Press **B** to turn it off and compare.

## Mouse

Grown-ups can click any round button, on the menu or in a game, and it presses straight away with no holding. Move the mouse to see the pointer. Anywhere else, holding the mouse button down works like one more hand: slice the watermelon, pop a bubble, or drag a letter to its place. The code is in `src/mouse.js`.

## Swing power

Bowling and Balloon feel how hard you swing, and Fruit Splat and Goalie make a bigger splash for it. It's measured against the player's own body size, so a small player at the back of the room can hit as hard as a grown-up. Press **D** to see the fastest swing of the last two seconds. Golf measures its own way (from the unsmoothed camera points, over the whole downswing) but the same setting below changes it too. If "super" is too hard to reach, add `?swing=12` to the address; if it happens all the time, try `?swing=20` (normal is 16).

## Two players

Hold a hand on the 👤 button at the top right of the menu (or press **P**) to switch to two players. Player 1 has pink and yellow hands and player 2 has blue and green. Everyone's hands count in every game, the goalie animals aim at either player, and Jump watches both of you. Scores are shared ("Together you ...").

## Music

Every screen has its own song: free tracks by Kevin MacLeod (CC BY 4.0, credited on the 📜 Credits screen and in [`assets/music/CREDITS.md`](assets/music/CREDITS.md)) for the menu and each game, softer music for the talking games (it also dips down whenever the game is speaking), and a little made-up chiptune tune as a backup if a song can't play (add `?tunes` to the address to hear those instead). Hold a hand on the 🎵 button on the menu (or press **V**) to step the volume through off, quiet, normal and loud; the choice is remembered.

**Your own songs:** drop song files (mp3, m4a, ...) into the `music` folder next to `play.bat` and they play instead, on every screen. Or make a folder per game (`music/menu`, `music/fruit`, `music/freeze`, ...) to give each game its own songs. The folder is ignored by git, so the songs stay on your computer. Details are in [`music/README.txt`](music/README.txt).
## Sticker book

Every round can earn stickers: one for playing a game the first time, then more for big rounds (10 fruit, 10 saves, 40 bubbles...), for playing lots of rounds, and for big totals over time. The last sticker on each page is a gold one that takes real effort. New stickers pop up big at the end of the round, and the game says "You got a new sticker!".

Hold a hand on the 📒 **Stickers** button at the top left of the menu (or press **K**) to open the book. There's one page per game; stickers you have are shiny, and the ones still to win show as dark shadows with a ❓, so a non-reader can see what's left. Hold a hand on the big arrows (or press ← →) to turn the page. A ✨ on the menu button means there's a new sticker to look at. Under each sticker is a short note for grown-ups saying how to win it.

Stickers are saved in the browser on this computer (localStorage), so they stay between sessions. To start over, run `localStorage.removeItem('stickers')` in the browser console.

Adding stickers for a new game: call `registerStickers()` from the game's file and `this.app.stickers.roundOver('mygame', { score })` when a round ends. See the top of `src/stickers.js`.

## Silly Dogs

Hold a hand on the 🐶 button on the menu (or press **G**) to turn it on; the choice is remembered. After that, whenever a dog wanders into the picture it breathes fire, farts, burps a rainbow, shoots laser eyes, does a giant WOOF or puts on sunglasses, over the top of whichever game you're playing. Each dog gets its own tricks, a few seconds apart. It does nothing in Fox Run and Fox Flight, which don't show the camera full-screen.

The dog spotting runs on this computer in a background worker, on the processor rather than the graphics chip, to leave body tracking alone. Press **D** to see what it has found (green box: dog, yellow circle: face) and how long each look takes. Add `?dogtrick=fire` (or `fart`, `rainbow`, `laser`, `woof`, `shades`) to the address to see just one trick. A cat counts as a dog.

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
| 4 | Fox Run |
| 5 | Spell It |
| 6 | Numbers |
| 7 | Sounds |
| 8 | Bowling |
| 9 | Balloon |
| Z | Freeze Dance |
| A | Fox Flight |
| U | Scuba |
| W | Jungle |
| Y | Playground |
| O | Golf |
| J | Hockey |
| Q | Yoga (in Golf, Q changes club) |
| E | Tennis |
| X | Boxing test |
| K | Sticker book (← → turn pages) |
| P | Switch between 1 and 2 players |
| V | Music volume: off / quiet / normal / loud |
| G | Silly dogs on/off |
| I | Credits |
| B | Reach zone on/off |
| 0 | Body check (skeleton view) |
| C | Redo the "step into the box" setup |
| N | Skip the setup box (also skips a word in Spell It, Numbers and Sounds) |
| L | Lock-on to the player on/off |
| R | Start a new round right away |
| F | Fullscreen on/off |
| D | Info panel: tracking speed, model, camera picker |
| S | Skeleton on/off (faint skeleton in Fruit Splat) |
| M | Switch pose model: `lite` (fastest), `full` (balanced, the default) or `heavy` (most accurate, slowest). The D panel has a menu for it too |

Add `?debug` to the URL to open the info panel automatically, or `?round=30` to change the round length in seconds.

## Tips

- **Light the player from the front.** A bright window behind them makes tracking jumpy.
- Check the info panel: 25 to 30 fps tracking feels great. If it's below about 20, press **M** to try the `lite` model. If tracking is jumpy and you have speed to spare, try `heavy`.
- If the skeleton ever flips sideways, the game now skips those frames and makes the tracker look for the player again. The info panel counts the skipped frames and re-detects, and shows how long the last re-detect paused the game.
- If the browser blocked the camera, click the camera icon in the address bar and allow it.

## How it's built

Plain JavaScript modules, no build step. Everything needed is in the repo, so it works offline.

- `src/pose.js`: webcam + MediaPipe Pose Landmarker, One Euro smoothing, a torso sanity check that skips impossible frames, mirrored coordinates, hand "cursors"
- `src/stage.js`: full-screen canvas that draws the mirrored camera and maps pose points to the screen
- `src/main.js`: app shell (start screen, frame loop, keys, switching between games)
- `src/hands.js`: hand trails, the body-relative reach zone, and the swipe segments games use for hit tests
- `src/swing.js`: how hard a swing is, from gentle to full power
- `src/audio.js`: synthesized sound effects (no audio files)
- `src/coach.js`: "step back" / "move to the middle" prompts
- `src/theme.js`: the game's name, font and outline color
- `src/cast.js`: the fox and the raccoon
- `src/howto.js`: the fox's how-to-play for each game
- `src/wipe.js`: the change from one screen to the next
- `src/pranks.js`: shared parts of the raccoon's pranks
- `src/icons.js`: our own menu icons, used in place of the matching emoji
- `src/scenes/title.js`: the title screen behind the Start button
- `assets/fonts/`: Fredoka (SIL Open Font License)
- `src/ui.js`: shared drawing helpers and the hold-to-press button
- `src/scenes/menu.js`: picture menu
- `src/scenes/fruit.js`: Fruit Splat
- `src/scenes/goalie.js`: Goalie
- `src/scenes/bubbles.js`: Bubbles
- `src/scenes/run.js`: Fox Run
- `src/scenes/plane.js`: Fox Flight
- `src/wings.js`: turns arm angles into steering for Fox Flight
- `src/island.js`: the shape of the Fox Flight island, where its thermals and storms are, and how the plane flies
- `src/flightworld.js`: draws the island and planes in 3D
- `src/scenes/spell.js`: Spell It (word list at the top of the file)
- `src/speech.js`: spoken prompts (browser text-to-speech)
- `src/grab.js`: pick-up-and-carry for tiles (used by Numbers and Sounds)
- `src/scenes/numbers.js`: Numbers
- `src/scenes/sounds.js`: Sounds (picture list at the top of the file)
- `src/scenes/bowling.js`: Bowling
- `src/scenes/boxing.js`: Boxing test
- `src/punch.js`: three ways to spot a punch, compared by the Boxing test
- `src/scenes/scuba.js`: Scuba
- `src/swimming.js`: turns arm strokes, leaning and arm height into swimming
- `src/reef.js`: the shape of the reef, where everything lives and how the fox swims
- `src/reefworld.js`: draws the reef and its creatures in 3D
- `src/scenes/jungle.js`: Jungle
- `src/vines.js`: the jungle's vines, and how the fox swings, flies and bounces
- `src/jungleart.js`: draws the jungle's animals
- `src/jungleworld.js`: the jungle in 3D
- `src/course.js`: the jungle's obstacle course
- `src/runmoves.js`: reads jumping, ducking, leaning and one-arm reaches
- `src/backfox.js`: the fox from behind in 3D, and the camera that chases him
- `src/scenes/golf.js`: Golf
- `src/golfswing.js`: spots a golf swing or a putt from the hands, including side-on swings that stay on one side of the body
- `src/golfcourse.js`: the golf holes, and how the ball flies, bounces and rolls
- `src/golfworld.js`: draws the holes and the silly things in 3D
- `src/clubs.js`: the golf clubs, what each does and how it looks
- `src/scenes/hockey.js`: Hockey
- `src/skating.js`: turns side-to-side movement into skating, and tells a shot from the arms swinging along
- `src/hockeyrink.js`: how the fox skates, how the puck flies and how each goalie plays
- `src/hockeyworld.js`: draws the rink, the crowd and the goalies in 3D
- `src/world3d.js`: the 3D setup shared by Golf, Fox Flight, Hockey and Scuba
- `src/scenes/tennis.js`: Tennis
- `src/tennisswing.js`: spots a tennis swing of either hand
- `src/scenes/yoga.js`: Yoga, the voice-led sun salutation
- `src/sunflow.js`: the sun salutation itself: its poses, how to recognise each from the side, and the cues (add more there)
- `src/scenes/balloon.js`: Balloon (balloon tennis)
- `src/scenes/freeze.js`: Freeze Dance (uses the shared music player when there is one, else a small built-in beat)
- `src/photo.js`: action photos and the end-of-round screen
- `src/dogs.js`, `src/dog-worker.js`, `src/dogface.js`: find the dogs and their faces
- `src/dogshow.js`: the silly dog tricks
- `src/scenes/bodycheck.js`: skeleton view
- `vendor/three/`: `three` 0.188.0 for the 3D in Fox Flight and Golf (MIT); only loaded when one of them is opened
- `vendor/mediapipe/`: `@mediapipe/tasks-vision` 1.3.0 (Apache 2.0)
- `models/`: MediaPipe pose landmarker models (`lite`, `full` and `heavy`)
- `models/dog_*`: dog finder and dog face models (see `models/DOG_MODELS.md`)
- `serve.py` / `play.bat`: tiny local server (the camera needs `localhost`); also saves photos to `photos/`

## Roadmap

1. ✅ Camera and skeleton foundation
2. ✅ Fruit Splat: fruit slicing for little kids (big, slow fruit, no way to lose)
3. ✅ Picture menu (hold a hand to pick) and Goalie
4. ✅ Bubbles, two players, action photos
5. ✅ Reach zone for the screen edges; Fox Run replaces Jump & Duck
6. ✅ Bowling, balloon tennis, freeze dance
7. ✅ Fox Flight: tilt your arms to fly a plane, now over a full 3D island
8. ✅ Golf: three 3D courses, with silly clubs and giant pugs
9. ✅ Hockey: skate a breakaway and beat five silly goalies
10. ✅ Tennis: rally with the fox
11. ✅ Scuba: swim round a reef with your own arms
12. ✅ Jungle: an obstacle course of running, vines, a cliff and a river

Parked for later: a real **Boxing** game with the raccoon holding the punching pads. See [IDEAS.md](IDEAS.md).
