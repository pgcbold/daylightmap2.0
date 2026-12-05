class DaylightMap {
  constructor(svg, date, options = {}) {
    if (!svg) {
      throw new TypeError("DaylightMap must be instantiated with a valid SVG");
    }

    this.options = {
      tickDur: options.tickDur || 400,
      shadowOpacity: options.shadowOpacity || 0.7,
      bgColorLeft: options.bgColorLeft || "#42448A",
      bgColorRight: options.bgColorRight || "#42448A",
      lightsColor: options.lightsColor || "#FFBEA0",
      lightsOpacity: options.lightsOpacity || 1,
      sunOpacity: options.sunOpacity || 0.4,
      labelColor12And6: options.labelColor12And6 || "#ffffff",
      labelFontSize12And6: options.labelFontSize12And6 || "20px",
      labelFont12And6: options.labelFont12And6 || "sans-serif",
      labelBold12And6: options.labelBold12And6 != null ? options.labelBold12And6 : false,
      labelOffsetX12And6: options.labelOffsetX12And6 != null ? options.labelOffsetX12And6 : 6,
      labelOffsetY12And6: options.labelOffsetY12And6 != null ? options.labelOffsetY12And6 : 15,
      labelOpacity12And6: options.labelOpacity12And6 != null ? options.labelOpacity12And6 : 1,
      labelBoxColor12And6: options.labelBoxColor12And6 || "#000000",
      labelBoxOpacity12And6: options.labelBoxOpacity12And6 != null ? options.labelBoxOpacity12And6 : 0.6,
      labelBoxPaddingX12And6: options.labelBoxPaddingX12And6 != null ? options.labelBoxPaddingX12And6 : 6,
      labelBoxPaddingY12And6: options.labelBoxPaddingY12And6 != null ? options.labelBoxPaddingY12And6 : 3,
      labelBoxRadius12And6: options.labelBoxRadius12And6 != null ? options.labelBoxRadius12And6 : 5,
      labelColor3And9: options.labelColor3And9 || "#ffffff",
      labelFontSize3And9: options.labelFontSize3And9 || "10px",
      labelFont3And9: options.labelFont3And9 || "sans-serif",
      labelBold3And9: options.labelBold3And9 != null ? options.labelBold3And9 : false,
      labelOffsetX3And9: options.labelOffsetX3And9 != null ? options.labelOffsetX3And9 : 5,
      labelOffsetY3And9: options.labelOffsetY3And9 != null ? options.labelOffsetY3And9 : 8,
      labelOpacity3And9: options.labelOpacity3And9 != null ? options.labelOpacity3And9 : 0.7,
      labelBoxColor3And9: options.labelBoxColor3And9 || "#000000",
      labelBoxOpacity3And9: options.labelBoxOpacity3And9 != null ? options.labelBoxOpacity3And9 : 0.5,
      labelBoxPaddingX3And9: options.labelBoxPaddingX3And9 != null ? options.labelBoxPaddingX3And9 : 4,
      labelBoxPaddingY3And9: options.labelBoxPaddingY3And9 != null ? options.labelBoxPaddingY3And9 : 2,
      labelBoxRadius3And9: options.labelBoxRadius3And9 != null ? options.labelBoxRadius3And9 : 3
    };

    this.PRECISION_LAT = 1;
    this.PRECISION_LNG = 10;

    this.MAP_WIDTH = window.innerWidth || document.documentElement.clientWidth || 1200;
    this.MAP_HEIGHT = window.innerHeight || document.documentElement.clientHeight || 600;
    this.updateScalars();

    this.WORLD_PATHS_URL = "https://" + "cdn.jsdelivr.net/npm/world-atlas@1.1.4/world/50m.json";
    this.SVG_NS = "http://" + "www.w3.org/2000/svg";
    this.svg = svg;
    this.currDate = date || new Date();
    this.worldData = null;
    this.cities = this.getBuiltInCities();

    window.addEventListener("resize", () => {
      const w = window.innerWidth || document.documentElement.clientWidth;
      const h = window.innerHeight || document.documentElement.clientHeight;
      if (w > 0 && h > 0) {
        this.MAP_WIDTH = w;
        this.MAP_HEIGHT = h;
        this.updateScalars();
        this.drawAll();
      }
    });
  }

  updateScalars() {
    this.SCALAR_X = this.MAP_WIDTH / 360;
    this.SCALAR_Y = this.MAP_HEIGHT / 180;
    this.PROJECTION_SCALE = this.MAP_WIDTH / 6.25;
  }

  colorLuminance(hex, lum = 0) {
    let c = null;
    let i = 0;
    let rgb = "#";
    hex = String(hex).replace(/[^0-9a-f]/gi, "");
    if (hex.length < 6) {
      hex = hex[0] + hex[0] + hex[1] + hex[1] + hex[2] + hex[2];
    }
    while (i < 3) {
      c = parseInt(hex.substr(i * 2, 2), 16);
      c = Math.round(Math.min(Math.max(0, c + c * lum), 255)).toString(16);
      rgb += ("00" + c).substr(c.length);
      i++;
    }
    return rgb;
  }

  // Built-in solar position math fallback if SunCalc CDN is blocked
  getSunAltitude(date, lat, lng) {
    if (typeof SunCalc !== "undefined" && SunCalc !== null) {
      return SunCalc.getPosition(date, lat, lng).altitude;
    }
    const rad = Math.PI / 180;
    const dayMs = 86400000;
    const J2000 = 2451545;
    const d = date.valueOf() / dayMs - 0.5 + 2440588 - J2000;
    const M = rad * (357.5291 + 0.98560028 * d);
    const C = rad * (1.9148 * Math.sin(M) + 0.02 * Math.sin(2 * M));
    const L = M + C + 102.9372 * rad + Math.PI;
    const dec = Math.asin(Math.sin(L) * Math.sin(23.4397 * rad));
    const ra = Math.atan2(Math.sin(L) * Math.cos(23.4397 * rad), Math.cos(L));
    const H = rad * (280.16 + 360.9856235 * d) + lng * rad - ra;
    const phi = lat * rad;
    return Math.asin(Math.sin(phi) * Math.sin(dec) + Math.cos(phi) * Math.cos(dec) * Math.cos(H));
  }

  isDaylight(lat, lng) {
    return this.getSunAltitude(this.currDate, lat, lng) > 0;
  }

  isNorthSun() {
    return this.isDaylight(90, 0);
  }

  getSunriseSunsetLatitude(lng, northSun) {
    const startLat = northSun ? -90 : 90;
    const endLat = northSun ? 90 : -90;
    const delta = northSun ? this.PRECISION_LAT : -this.PRECISION_LAT;
    let lat = startLat;
    while (lat !== endLat) {
      if (this.isDaylight(lat, lng)) {
        return lat;
      }
      lat += delta;
    }
    return lat;
  }

  getSunLatLng() {
    let bestLng = 0;
    let bestLat = 0;
    let peak = -Infinity;
    for (let lng = -180; lng < 180; lng += 2) {
      for (let lat = -90; lat <= 90; lat += 5) {
        const alt = this.getSunAltitude(this.currDate, lat, lng);
        if (alt > peak) {
          peak = alt;
          bestLat = lat;
          bestLng = lng;
        }
      }
    }
    return { lat: bestLat, lng: bestLng };
  }

  coordToXY(lat, lng) {
    return {
      x: (lng + 180) * this.SCALAR_X,
      y: this.MAP_HEIGHT - (lat + 90) * this.SCALAR_Y
    };
  }

  wrapLongitude(lng) {
    return (((lng + 180) % 360) + 360) % 360 - 180;
  }

  getSolarHourInfo(offsetHours) {
    const hour24 = (((12 + offsetHours) % 24) + 24) % 24;
    const period = hour24 < 12 ? "AM" : "PM";
    let hour12 = hour24 % 12;
    if (hour12 === 0) hour12 = 12;
    return {
      hour12: hour12,
      isMajor: hour12 === 12 || hour12 === 6,
      label: `${hour12} ${period}`
    };
  }

  getLabelGroupStyle(isMajor) {
    if (isMajor) {
      return {
        color: this.options.labelColor12And6,
        fontSize: this.options.labelFontSize12And6,
        fontFamily: this.options.labelFont12And6,
        fontWeight: this.options.labelBold12And6 ? "bold" : "normal",
        offsetX: this.options.labelOffsetX12And6,
        offsetY: this.options.labelOffsetY12And6,
        opacity: this.options.labelOpacity12And6,
        boxColor: this.options.labelBoxColor12And6,
        boxOpacity: this.options.labelBoxOpacity12And6,
        boxPadX: this.options.labelBoxPaddingX12And6,
        boxPadY: this.options.labelBoxPaddingY12And6,
        boxRadius: this.options.labelBoxRadius12And6
      };
    }
    return {
      color: this.options.labelColor3And9,
      fontSize: this.options.labelFontSize3And9,
      fontFamily: this.options.labelFont3And9,
      fontWeight: this.options.labelBold3And9 ? "bold" : "normal",
      offsetX: this.options.labelOffsetX3And9,
      offsetY: this.options.labelOffsetY3And9,
      opacity: this.options.labelOpacity3And9,
      boxColor: this.options.labelBoxColor3And9,
      boxOpacity: this.options.labelBoxOpacity3And9,
      boxPadX: this.options.labelBoxPaddingX3And9,
      boxPadY: this.options.labelBoxPaddingY3And9,
      boxRadius: this.options.labelBoxRadius3And9
    };
  }

  buildTerminatorPath() {
    const northSun = this.isNorthSun();
    let d = "";
    for (let lng = -180; lng <= 180; lng += 5) {
      const lat = this.getSunriseSunsetLatitude(lng, northSun);
      const pt = this.coordToXY(lat, lng);
      d += (lng === -180 ? "M " : " L ") + `${pt.x.toFixed(1)},${pt.y.toFixed(1)}`;
    }
    if (northSun) {
      d += ` L ${this.MAP_WIDTH},${this.MAP_HEIGHT} L 0,${this.MAP_HEIGHT} Z`;
    } else {
      d += ` L ${this.MAP_WIDTH},0 L 0,0 Z`;
    }
    return d;
  }

  createSvgEl(tag, attrs = {}) {
    const el = document.createElementNS("http://w3.org", tag);
    for (const key in attrs) {
      el.setAttribute(key, attrs[key]);
    }
    return el;
  }

  // Built-in simplified world continents so map draws even if all CDNs fail
  getFallbackContinents() {
    return new Array(
      // North America
      new Array(new Array(-168,66),new Array(-140,70),new Array(-95,72),new Array(-60,60),new Array(-55,47),new Array(-75,35),new Array(-81,25),new Array(-97,26),new Array(-90,16),new Array(-78,8),new Array(-87,13),new Array(-105,20),new Array(-117,32),new Array(-124,48),new Array(-138,59),new Array(-165,60)),
      // Greenland
      new Array(new Array(-55,60),new Array(-43,60),new Array(-20,70),new Array(-22,82),new Array(-58,82),new Array(-55,68)),
      // South America
      new Array(new Array(-78,9),new Array(-62,10),new Array(-35,-6),new Array(-39,-18),new Array(-48,-28),new Array(-58,-38),new Array(-68,-54),new Array(-75,-52),new Array(-71,-30),new Array(-81,-5),new Array(-78,9)),
      // Europe
      new Array(new Array(-9,36),new Array(3,43),new Array(-4,48),new Array(8,54),new Array(10,58),new Array(5,61),new Array(25,71),new Array(40,67),new Array(60,68),new Array(60,50),new Array(40,45),new Array(28,41),new Array(23,37),new Array(15,38),new Array(12,44),new Array(3,43),new Array(-9,36)),
      // UK & Ireland
      new Array(new Array(-6,50),new Array(1,51),new Array(-2,58),new Array(-6,57)),
      // Africa
new Array(new Array(-17,15),new Array(-6,35),new Array(10,37),new Array(32,31),new Array(43,12),new Array(51,12),new Array(40,-10),new Array(35,-25),new Array(20,-35),new Array(15,-28),new Array(12,-6),new Array(9,4),new Array(-8,5),new Array(-17,15)),
// Madagascar
new Array(new Array(44,-25),new Array(47,-25),new Array(50,-13),new Array(47,-15)),
// Asia
new Array(new Array(28,41),new Array(40,45),new Array(60,50),new Array(60,68),new Array(105,76),new Array(140,73),new Array(178,66),new Array(160,55),new Array(140,52),new Array(130,42),new Array(122,38),new Array(121,25),new Array(108,21),new Array(109,12),new Array(103,2),new Array(98,16),new Array(90,22),new Array(80,8),new Array(72,20),new Array(62,25),new Array(48,30),new Array(58,22),new Array(44,13),new Array(35,32),new Array(28,41)),
// Japan
new Array(new Array(130,31),new Array(140,36),new Array(145,44),new Array(140,42),new Array(135,34)),
// Indonesia / Maritime SE Asia
new Array(new Array(96,5),new Array(105,-6),new Array(118,-8),new Array(117,6),new Array(109,1)),
new Array(new Array(131,-2),new Array(148,-6),new Array(148,-10),new Array(135,-8)),
// Australia
new Array(new Array(114,-22),new Array(130,-12),new Array(142,-11),new Array(153,-28),new Array(148,-38),new Array(136,-35),new Array(128,-32),new Array(115,-34),new Array(114,-22)),
// New Zealand
new Array(new Array(167,-46),new Array(174,-41),new Array(178,-37),new Array(173,-35),new Array(171,-43)),
// Antarctica
new Array(new Array(-180,-75),new Array(-120,-73),new Array(-60,-65),new Array(0,-70),new Array(60,-68),new Array(120,-67),new Array(180,-75),new Array(180,-90),new Array(-180,-90))
);
}
getBuiltInCities() {
return new Array(
{ lat: 40.71, lng: -74.01, pop: 8800000 },
{ lat: 34.05, lng: -118.24, pop: 3900000 },
{ lat: 41.88, lng: -87.63, pop: 2700000 },
{ lat: 29.76, lng: -95.37, pop: 2300000 },
{ lat: 38.90, lng: -77.04, pop: 700000 },
{ lat: 43.65, lng: -79.38, pop: 2900000 },
{ lat: 19.43, lng: -99.13, pop: 9200000 },
{ lat: -23.55, lng: -46.63, pop: 12300000 },
{ lat: -34.60, lng: -58.38, pop: 3100000 },
{ lat: -12.05, lng: -77.04, pop: 9700000 },
{ lat: 4.71, lng: -74.07, pop: 7400000 },
{ lat: 51.51, lng: -0.13, pop: 8900000 },
{ lat: 48.86, lng: 2.35, pop: 2100000 },
{ lat: 52.52, lng: 13.40, pop: 3600000 },
{ lat: 40.42, lng: -3.70, pop: 3200000 },
{ lat: 41.90, lng: 12.50, pop: 2800000 },
{ lat: 55.76, lng: 37.62, pop: 12500000 },
{ lat: 41.01, lng: 28.98, pop: 15400000 },
{ lat: 30.04, lng: 31.24, pop: 9500000 },
{ lat: 6.52, lng: 3.38, pop: 14800000 },
{ lat: -26.20, lng: 28.05, pop: 5600000 },
{ lat: -1.29, lng: 36.82, pop: 4400000 },
{ lat: 25.20, lng: 55.27, pop: 3300000 },
{ lat: 24.71, lng: 46.68, pop: 7600000 },
{ lat: 35.69, lng: 51.39, pop: 8700000 },
{ lat: 19.08, lng: 72.88, pop: 12400000 },
{ lat: 28.61, lng: 77.21, pop: 16700000 },
{ lat: 12.97, lng: 77.59, pop: 8400000 },
{ lat: 22.57, lng: 88.36, pop: 4500000 },
{ lat: 13.76, lng: 100.50, pop: 10500000 },
{ lat: 1.35, lng: 103.82, pop: 5700000 },
{ lat: -6.21, lng: 106.85, pop: 10500000 },
{ lat: 14.60, lng: 120.98, pop: 13400000 },
{ lat: 22.32, lng: 114.17, pop: 7500000 },
{ lat: 31.23, lng: 121.47, pop: 24200000 },
{ lat: 39.90, lng: 116.41, pop: 21500000 },
{ lat: 37.57, lng: 126.98, pop: 9700000 },
{ lat: 35.68, lng: 139.65, pop: 13900000 },
{ lat: -33.87, lng: 151.21, pop: 5300000 },
{ lat: -37.81, lng: 144.96, pop: 5000000 },
{ lat: -36.85, lng: 174.76, pop: 1600000 }
);
}
drawAll() {
while (this.svg.firstChild) {
this.svg.removeChild(this.svg.firstChild);
}
this.svg.setAttribute("width", this.MAP_WIDTH);
this.svg.setAttribute("height", this.MAP_HEIGHT);
this.svg.setAttribute("viewBox", 0 0 ${this.MAP_WIDTH} ${this.MAP_HEIGHT});
// 1. Defs (gradients)
const defs = this.createSvgEl("defs");
const bgGrad = this.createSvgEl("linearGradient", { id: "bgGradient", x1: "0%", y1: "0%", x2: "100%", y2: "0%" });
bgGrad.appendChild(this.createSvgEl("stop", { offset: "0%", "stop-color": this.options.bgColorLeft }));
bgGrad.appendChild(this.createSvgEl("stop", { offset: "100%", "stop-color": this.options.bgColorRight }));
defs.appendChild(bgGrad);
const sunGrad = this.createSvgEl("radialGradient", { id: "sunGradient", cx: "50%", cy: "50%", r: "50%" });
sunGrad.appendChild(this.createSvgEl("stop", { offset: "0%", "stop-color": "#FFF2A6", "stop-opacity": this.options.sunOpacity }));
sunGrad.appendChild(this.createSvgEl("stop", { offset: "100%", "stop-color": "#FFF2A6", "stop-opacity": "0" }));
defs.appendChild(sunGrad);
this.svg.appendChild(defs);
// 2. Ocean background
this.svg.appendChild(this.createSvgEl("rect", {
class: "map-bg",
width: this.MAP_WIDTH,
height: this.MAP_HEIGHT,
fill: "url(#bgGradient)"
}));
// 3. Continents (D3/TopoJSON if loaded, otherwise built-in polygons)
const landColor = this.colorLuminance(this.options.bgColorLeft, -0.25);
if (this.worldData && typeof d3 !== "undefined" && typeof topojson !== "undefined") {
const projection = d3.geo.equirectangular()
.scale(this.PROJECTION_SCALE)
.translate(new Array(this.MAP_WIDTH / 2, this.MAP_HEIGHT / 2))
.precision(0.1);
const pathGen = d3.geo.path().projection(projection);
const land = topojson.feature(this.worldData, this.worldData.objects.land);
this.svg.appendChild(this.createSvgEl("path", {
class: "land",
d: pathGen(land),
fill: landColor
}));
} else {
const continents = this.getFallbackContinents();
let pathD = "";
for (let i = 0; i < continents.length; i++) {
const ring = continents[i];
for (let j = 0; j < ring.length; j++) {
const pt = this.coordToXY(ring[j][1], ring[j][0]);
pathD += (j === 0 ? "M " : " L ") + ${pt.x.toFixed(1)},${pt.y.toFixed(1)};
}
pathD += " Z ";
}
this.svg.appendChild(this.createSvgEl("path", {
class: "land",
d: pathD,
fill: landColor
}));
}
// 4. Night shadow & sun glow
const sunLatLng = this.getSunLatLng();
const sunPos = this.coordToXY(sunLatLng.lat, sunLatLng.lng);
const sunRadius = Math.max(this.MAP_WIDTH * 0.12, 80);
this.svg.appendChild(this.createSvgEl("circle", {
class: "sun-glow",
cx: sunPos.x,
cy: sunPos.y,
r: sunRadius,
fill: "url(#sunGradient)"
}));
this.svg.appendChild(this.createSvgEl("path", {
class: "night-shadow",
d: this.buildTerminatorPath(),
fill: "#0B1021",
opacity: this.options.shadowOpacity
}));
// 5. Cities (lit up at night)
const citiesGroup = this.createSvgEl("g", { class: "cities" });
for (let i = 0; i < this.cities.length; i++) {
const c = this.cities[i];
const pos = this.coordToXY(c.lat, c.lng);
const r = Math.min(Math.max(Math.sqrt(c.pop / 1000000) * 1.1, 1.2), 3);
const isLit = !this.isDaylight(c.lat, c.lng);
citiesGroup.appendChild(this.createSvgEl("circle", {
cx: pos.x,
cy: pos.y,
r: r,
fill: this.options.lightsColor,
opacity: isLit ? this.options.lightsOpacity : 0
}));
}
this.svg.appendChild(citiesGroup);
// 6. Solar hour lines & labels
const hoursGroup = this.createSvgEl("g", { class: "solar-hours" });
for (let offset = -12; offset < 12; offset += 3) {
const info = this.getSolarHourInfo(offset);
const style = this.getLabelGroupStyle(info.isMajor);
const lng = this.wrapLongitude(sunLatLng.lng + offset * 15);
const x = (lng + 180) * this.SCALAR_X;
hoursGroup.appendChild(this.createSvgEl("line", {
x1: x,
y1: 0,
x2: x,
y2: this.MAP_HEIGHT,
stroke: style.color,
"stroke-width": info.isMajor ? "1" : "0.5",
"stroke-dasharray": info.isMajor ? "none" : "3,3",
opacity: style.opacity * 0.35
}));
const box = this.createSvgEl("rect", {
rx: style.boxRadius,
ry: style.boxRadius,
fill: style.boxColor,
opacity: style.boxOpacity
});
hoursGroup.appendChild(box);
const text = this.createSvgEl("text", {
x: x + style.offsetX,
y: style.offsetY + parseFloat(style.fontSize),
fill: style.color,
"font-family": style.fontFamily,
"font-size": style.fontSize,
"font-weight": style.fontWeight,
opacity: style.opacity
});
text.textContent = info.label;
hoursGroup.appendChild(text);
const bbox = text.getBBox();
box.setAttribute("x", bbox.x - style.boxPadX);
box.setAttribute("y", bbox.y - style.boxPadY);
box.setAttribute("width", bbox.width + style.boxPadX * 2);
box.setAttribute("height", bbox.height + style.boxPadY * 2);
}
this.svg.appendChild(hoursGroup);
}
updateDate(date) {
this.currDate = date || new Date();
this.drawAll();
}
init() {
// Draw immediately with built-in geometry so page is never blank
this.drawAll();
// Upgrade to high-res 50m world map if network allows
fetch(this.WORLD_PATHS_URL)
.then((res) => res.json())
.then((world) => {
this.worldData = world;
this.drawAll();
})
.catch(() => {
// Fallback continents remain visible if offline/blocked
});
}
}
document.addEventListener("DOMContentLoaded", () => {
const svgEl = document.getElementById("daylight-map") || document.querySelector(".container svg");
if (svgEl) {
const map = new DaylightMap(svgEl, new Date());
map.init();
const updateClock = () => {
const now = new Date();
const timeEl = document.querySelector(".curr-time > span");
const dateEl = document.querySelector(".curr-date > span");
if (timeEl) {
timeEl.textContent = now.toLocaleTimeString(new Array(), { hour: "2-digit", minute: "2-digit" });
}
if (dateEl) {
dateEl.textContent = now.toLocaleDateString(new Array(), { month: "short", day: "numeric" });
}
map.updateDate(now);
};
updateClock();
setInterval(updateClock, 60000);
}
});
