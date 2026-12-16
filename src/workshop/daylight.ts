import { Color, Vector2, Vector3 } from 'three';

// Bearings run from +Z towards +X, as in views.radial. All consumers
// use the direction *to* the sun. Light travels in the opposite direction.
const bearing=-143*Math.PI/180;
const altitude=Math.atan(.568);
export const daylight={
  sun:new Vector3(Math.sin(bearing)*Math.cos(altitude),Math.sin(altitude),Math.cos(bearing)*Math.cos(altitude)),
  direct:new Color(0xffe5c0),
  diffuse:new Color(0xabcee8),
  irradiance:5.65,
  wind:new Vector2(.0031,-.00136), // horizontal sky-plane units / s
  sill:4.05,head:7.405,roof:8.14,oculus:2.10,
};
