// A ring at each station carries the rocker through the middle of the deck.
// The flat working area rolls into a softer rail before meeting the bottom foil.
export const DECK_HEIGHT = .064;
export const tail = -1.40, nose = 1.68;
export function boardSection(z: number) {
  const t = Math.max(0,Math.min(1,(z-tail)/(nose-tail)));
  const halfWidth = .312 * Math.pow(Math.max(0,4*t*(1-t)),.47) * (1+.07*(t-.5));
  const rocker = .102*Math.pow(Math.max(0,z/nose),3.2)+.047*Math.pow(Math.max(0,z/tail),3.5);
  return {halfWidth,rocker};
}
export function deckHeight(x: number,z: number) {
  if(z<tail||z>nose)return -Infinity;
  const {halfWidth,rocker}=boardSection(z);
  const u=Math.abs(x)/Math.max(halfWidth,.000001);
  if(u>1)return -Infinity;
  return DECK_HEIGHT + rocker - .040*(1-Math.pow(Math.max(0,1-u*u),.35));
}
// Vertical offset of the foil at a point on the section's unit circle.
export function foilHeight(rocker:number,sine:number){
  const thickness=sine>=0?.040*Math.pow(sine,.70):-.045*Math.pow(-sine,.82);
  return DECK_HEIGHT+rocker-.040+thickness;
}
