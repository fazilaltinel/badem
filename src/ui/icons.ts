// The interface's icons: Tabler outline set (MIT), inlined as SVG so they follow currentColor.
// One stroke weight everywhere; size comes from CSS (.i).
import ic_camera from "@tabler/icons/outline/camera.svg?raw";
import ic_menu_2 from "@tabler/icons/outline/menu-2.svg?raw";
import ic_map_pin from "@tabler/icons/outline/map-pin.svg?raw";
import ic_paw from "@tabler/icons/outline/paw.svg?raw";
import ic_x from "@tabler/icons/outline/x.svg?raw";
import ic_volume from "@tabler/icons/outline/volume.svg?raw";
import ic_volume_off from "@tabler/icons/outline/volume-off.svg?raw";
import ic_photo from "@tabler/icons/outline/photo.svg?raw";
import ic_trophy from "@tabler/icons/outline/trophy.svg?raw";
import ic_language from "@tabler/icons/outline/language.svg?raw";
import ic_info_circle from "@tabler/icons/outline/info-circle.svg?raw";
import ic_arrow_left from "@tabler/icons/outline/arrow-left.svg?raw";
import ic_share from "@tabler/icons/outline/share.svg?raw";
import ic_download from "@tabler/icons/outline/download.svg?raw";
import ic_map_2 from "@tabler/icons/outline/map-2.svg?raw";
import ic_chevron_left from "@tabler/icons/outline/chevron-left.svg?raw";
import ic_chevron_right from "@tabler/icons/outline/chevron-right.svg?raw";
import ic_trash from "@tabler/icons/outline/trash.svg?raw";
import ic_layout_grid from "@tabler/icons/outline/layout-grid.svg?raw";
import ic_zoom_in from "@tabler/icons/outline/zoom-in.svg?raw";
import ic_zoom_out from "@tabler/icons/outline/zoom-out.svg?raw";
import ic_sparkles from "@tabler/icons/outline/sparkles.svg?raw";
import ic_armchair from "@tabler/icons/outline/armchair.svg?raw";
import ic_moon from "@tabler/icons/outline/moon.svg?raw";
import ic_bread from "@tabler/icons/outline/bread.svg?raw";
import ic_keyboard from "@tabler/icons/outline/keyboard.svg?raw";
import ic_gauge from "@tabler/icons/outline/gauge.svg?raw";
import ic_arrow_back_up from "@tabler/icons/outline/arrow-back-up.svg?raw";
import ic_arrow_big_up from "@tabler/icons/outline/arrow-big-up.svg?raw";
import ic_grid_3x3 from "@tabler/icons/outline/grid-3x3.svg?raw";
import ic_help from "@tabler/icons/outline/help.svg?raw";
import ic_check from "@tabler/icons/outline/check.svg?raw";
import ic_fish from "@tabler/icons/outline/fish.svg?raw";
import ic_circle_dot from "@tabler/icons/outline/circle-dot.svg?raw";
import ic_feather from "@tabler/icons/outline/feather.svg?raw";
import ic_cat from "@tabler/icons/outline/cat.svg?raw";
import ic_ship from "@tabler/icons/outline/ship.svg?raw";
import ic_train from "@tabler/icons/outline/train.svg?raw";
import ic_car from "@tabler/icons/outline/car.svg?raw";
import ic_swimming from "@tabler/icons/outline/swimming.svg?raw";
import ic_home from "@tabler/icons/outline/home.svg?raw";
import ic_building_store from "@tabler/icons/outline/building-store.svg?raw";
import ic_building_monument from "@tabler/icons/outline/building-monument.svg?raw";
import ic_building_arch from "@tabler/icons/outline/building-arch.svg?raw";
import ic_building_castle from "@tabler/icons/outline/building-castle.svg?raw";
import ic_photo_star from "@tabler/icons/outline/photo-star.svg?raw";
import ic_lock from "@tabler/icons/outline/lock.svg?raw";
import ic_confetti from "@tabler/icons/outline/confetti.svg?raw";
import ic_building_mosque from "@tabler/icons/outline/building-mosque.svg?raw";
import ic_world from "@tabler/icons/outline/world.svg?raw";
import ic_ball from "@tabler/icons/outline/ball-football.svg?raw";
import ic_box from "@tabler/icons/outline/box.svg?raw";
import ic_scooter from "@tabler/icons/outline/scooter.svg?raw";
import ic_motorbike from "@tabler/icons/outline/motorbike.svg?raw";
import ic_wheel from "@tabler/icons/outline/steering-wheel.svg?raw";
import ic_walk from "@tabler/icons/outline/walk.svg?raw";
// Badem sitting, meowing and napping: drawn for the game in the same outline style (Tabler has no such cat)
import ic_cat_sit from "./icons/cat-sit.svg?raw";
import ic_cat_meow from "./icons/cat-meow.svg?raw";
import ic_cat_nap from "./icons/cat-nap.svg?raw";
import ic_hand_move from "@tabler/icons/outline/hand-move.svg?raw";
import ic_mouse from "@tabler/icons/outline/mouse.svg?raw";

const ICONS = {
  "camera": ic_camera,
  "menu-2": ic_menu_2,
  "map-pin": ic_map_pin,
  "paw": ic_paw,
  "hand-move": ic_hand_move,
  "mouse": ic_mouse,
  "x": ic_x,
  "volume": ic_volume,
  "volume-off": ic_volume_off,
  "photo": ic_photo,
  "trophy": ic_trophy,
  "language": ic_language,
  "info-circle": ic_info_circle,
  "arrow-left": ic_arrow_left,
  "share": ic_share,
  "download": ic_download,
  "map-2": ic_map_2,
  "chevron-left": ic_chevron_left,
  "chevron-right": ic_chevron_right,
  "trash": ic_trash,
  "layout-grid": ic_layout_grid,
  "zoom-in": ic_zoom_in,
  "zoom-out": ic_zoom_out,
  "sparkles": ic_sparkles,
  "armchair": ic_armchair,
  "moon": ic_moon,
  "bread": ic_bread,
  "keyboard": ic_keyboard,
  "gauge": ic_gauge,
  "arrow-back-up": ic_arrow_back_up,
  "arrow-big-up": ic_arrow_big_up,
  "grid-3x3": ic_grid_3x3,
  "help": ic_help,
  "check": ic_check,
  "fish": ic_fish,
  "circle-dot": ic_circle_dot,
  "feather": ic_feather,
  "cat": ic_cat,
  "ship": ic_ship,
  "train": ic_train,
  "car": ic_car,
  "swimming": ic_swimming,
  "home": ic_home,
  "building-store": ic_building_store,
  "building-monument": ic_building_monument,
  "building-arch": ic_building_arch,
  "building-castle": ic_building_castle,
  "photo-star": ic_photo_star,
  "lock": ic_lock,
  "confetti": ic_confetti,
  "building-mosque": ic_building_mosque,
  "world": ic_world,
  "ball-football": ic_ball,
  "box": ic_box,
  "scooter": ic_scooter,
  "motorbike": ic_motorbike,
  "steering-wheel": ic_wheel,
  "walk": ic_walk,
  "cat-sit": ic_cat_sit,
  "cat-meow": ic_cat_meow,
  "cat-nap": ic_cat_nap,
} as const;

export type IconName = keyof typeof ICONS;

/** An icon as inline SVG markup (decorative: hidden from screen readers). */
export function icon(name: IconName): string {
  return ICONS[name].replace("<svg", '<svg class="i" aria-hidden="true" focusable="false"').replace(/\s(width|height)="24"/g, "");
}
