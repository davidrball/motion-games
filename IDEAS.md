# Ideas for later

## Boxing with the raccoon (parked 1 January 2027)

A real boxing game for the living-room TV: the raccoon holds up punching pads, calls left or right, and gets bopped. David likes the idea and parked it to work on something else.

**What exists:** the Boxing test (key `X`, `src/scenes/boxing.js`), an experiment that asks for 10 punches and 10 other moves and scores three ways of spotting a punch (`src/punch.js`, tests in `tests/punch.test.mjs`).

**What we learned:** use **arm shape**. An arm pointing at the camera looks short, so a punch is the upper arm suddenly shrinking in the picture while the hand stays near the shoulder. MediaPipe's own depth guess adds nothing useful on top, and a Kinect isn't needed to spot punches.

One round on David's laptop (1 January 2027, `heavy` model, 17 fps):

| | Punches caught | Fooled by other moves |
|---|---|---|
| Depth guess | 4 of 10 | 3 of 10 |
| Hand speed (what the other games use) | 0 of 10 | 0 of 10 |
| **Arm shape** | **8 of 10** | **0 of 10** |

- Of arm shape's two misses, one was a "left" where the tracker saw the right arm punch, and one was a "right" where it saw no punch-like movement at all.
- Depth jumped clearly on right-hand punches but only slightly on left-hand ones.

On a 3D child-sized dummy at 6, 9 and 12 feet (the detectors were set up using this, so it flatters them):

| | Punches caught | False alarms |
|---|---|---|
| Depth guess | 21 of 24 | 23 |
| Hand speed | 12 of 24 | 34 |
| **Arm shape** | **24 of 24** | **3** |

**Still to find out**

- Only one round by a real player so far. Run the test with a small child, a few rounds each.
- Arm shape is set up for straight punches at the camera. Hooks and uppercuts haven't been tested.
- Hands may be mixed up now and then, so the game should be forgiving about left and right.
- Try the `full` model: 17 fps on `heavy` is slow for quick punches.

**To build it:** feed `PunchWatch` from `src/punch.js` each new camera frame, as `src/scenes/boxing.js` does, and use only the `shape` hits. Each test round's body positions are saved in `punchtests/` on the computer it ran on (not in git), for tuning the detector.
