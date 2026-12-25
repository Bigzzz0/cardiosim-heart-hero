// The parts of Phaser the patient room really uses. The published bundle also
// carries physics, tilemaps, particles, video and audio, about half of the file
// the player waits for. vite.config.ts swaps this in for 'phaser' in builds;
// `vite dev` keeps the full package. A new Phaser feature needs its module here;
// src/game/tests/phaserRoom.test.ts fails when the room uses one that is missing.
import Extend from 'phaser/src/utils/object/Extend';
import CONST from 'phaser/src/const';
import CONST_LOADER from 'phaser/src/loader/const';
import Game from 'phaser/src/core/Game';
import Scene from 'phaser/src/scene/Scene';
import Scenes from 'phaser/src/scene';
import Scale from 'phaser/src/scale';
import Clamp from 'phaser/src/math/Clamp';
import Rectangle from 'phaser/src/geom/rectangle/Rectangle';
import Image from 'phaser/src/gameobjects/image/Image';
import Container from 'phaser/src/gameobjects/container/Container';
import Text from 'phaser/src/gameobjects/text/Text';
import Graphics from 'phaser/src/gameobjects/graphics/Graphics';
import Arc from 'phaser/src/gameobjects/shape/arc/Arc';
import Ellipse from 'phaser/src/gameobjects/shape/ellipse/Ellipse';
import GameObject from 'phaser/src/gameobjects/GameObject';
// Each of these registers itself with the scene systems, a factory method or the loader.
import 'phaser/src/events';
import 'phaser/src/cameras/2d';
import 'phaser/src/data';
import 'phaser/src/input';
import 'phaser/src/time';
import 'phaser/src/tweens';
import 'phaser/src/gameobjects/DisplayList';
import 'phaser/src/gameobjects/UpdateList';
import 'phaser/src/gameobjects/GameObjectCreator';
import 'phaser/src/gameobjects/GameObjectFactory';
import 'phaser/src/gameobjects/image/ImageFactory';
import 'phaser/src/gameobjects/container/ContainerFactory';
import 'phaser/src/gameobjects/text/TextFactory';
import 'phaser/src/gameobjects/graphics/GraphicsFactory';
import 'phaser/src/gameobjects/shape/arc/ArcFactory';
import 'phaser/src/gameobjects/shape/ellipse/EllipseFactory';
import 'phaser/src/loader/LoaderPlugin';
import LoaderEvents from 'phaser/src/loader/events';
import ImageFile from 'phaser/src/loader/filetypes/ImageFile';

// The first draw of an <img> decodes it on the main thread: about 0.2 s for the room's
// pictures, a second or more on a phone, with the loading card frozen. A bitmap made from
// the downloaded file is decoded on another thread. The element stays as the fallback.
const useElement = ImageFile.prototype.onProcessImage;
ImageFile.prototype.onProcessImage = function () {
  if (this.state !== CONST_LOADER.FILE_LOADED || !window.createImageBitmap || this.src.startsWith('data:')) return useElement.call(this);
  this.state = CONST_LOADER.FILE_PROCESSING;
  fetch(this.src, { cache: 'force-cache' })
    .then(response => response.blob())
    .then(blob => createImageBitmap(blob, { premultiplyAlpha: 'premultiply' }))
    .then(bitmap => { this.data = bitmap; }, () => { /* Keep the element. */ })
    .then(() => { if (this.loader) this.onProcessComplete(); });
};

const Phaser = Extend(false, {
  Game, Scene, Scenes, Scale,
  Loader: { Events: LoaderEvents },
  Math: { Clamp },
  Geom: { Rectangle },
  GameObjects: { Image, Container, Text, Graphics, Arc, Ellipse, GameObject },
}, CONST);

export default Phaser;
