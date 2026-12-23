# Dog models

- `dog_detector.tflite`: EfficientDet-Lite0 (int8) from Google's
  [MediaPipe models](https://ai.google.dev/edge/mediapipe/solutions/vision/object_detector),
  Apache 2.0, trained on COCO. Finds dogs in the picture.
- `dog_face.bin`: a tiny network made for this game that finds the face inside a
  dog's box, so fire comes out of the right end. 48x48 RGB in; face centre and
  size out. The layers are in `src/dogface.js`; the file is just their float32
  weights in order. Trained on the head boxes in the
  [Oxford-IIIT Pet Dataset](https://www.robots.ox.ac.uk/~vgg/data/pets/)
  (Parkhi, Vedaldi, Zisserman, Jawahar; CC BY-SA 4.0). On 50 pug photos kept out
  of training, the predicted centre was on the face in all 50.
