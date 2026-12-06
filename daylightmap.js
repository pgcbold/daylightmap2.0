class DaylightMap {
  constructor(svg, date, options = {}) {
    if (!svg) {
      throw new TypeError("DaylightMap must be instantiated with a valid SVG");
    }

    this.options = {
      tickDur: options.tickDur || 400,
      shadowOpacity: options.shadowOpacity != null ? options.shadowOpacity : 0.7,
      bgColorLeft: options.bgColorLeft || "#42448A",
      bgColorRight: options.bgColorRight || "#42448A",
      lightsColor: options.lightsColor || "#FFBEA0",
      lightsOpacity: options.lightsOpacity != null ? options.lightsOpacity : 1,
      sunOpacity: options.sunOpacity != null ? options.sunOpacity : 0.4,
      minCityPopulation: options.minCityPopulation != null ? options.minCityPopulation : 50000,
      citiesDataUrl: options.citiesDataUrl || "./cities.json",
      // Unified label options for 12 & 6 marks (12 AM, 6 AM, 12 PM, 6 PM)
      labelColor12And6: options.labelColor12And6 || "#ffffff",
      labelFontSize12And6: options.labelFontSize12And6 || "20px",
      labelFont12And6: options.labelFont12And6 || "sans-serif",
      labelBold12And6: options.labelBold12And6 != null ? options.labelBold12And6 : false,
      labelOffsetX12And6: options.labelOffsetX12And6 != null ? options.labelOffsetX12And6 : 6,
      labelOffsetY12And6: options.labelOffsetY12And6 != null ? options.labelOffsetY12And6 : 15,
      labelOpacity12And6: options.labelOpacity12And6 != null ? options.labelOpacity12And6 : 1,
      // Background box options for 12 & 6 labels
      labelBoxColor12And6: options.labelBoxColor12And6 || "#000000",
      labelBoxOpacity12And6: options.labelBoxOpacity12And6 != null ? options.labelBoxOpacity12And6 : 0.6,
      labelBoxPaddingX12And6: options.labelBoxPaddingX12And6 != null ? options.labelBoxPaddingX12And6 : 6,
      labelBoxPaddingY12And6: options.labelBoxPaddingY12And6 != null ? options.labelBoxPaddingY12And6 : 3,
      labelBoxRadius12And6: options.labelBoxRadius12And6 != null ? options.labelBoxRadius12And6 : 5,
      // Unified label options for 3 & 9 marks (3 AM, 9 AM, 3 PM, 9 PM)
      labelColor3And9: options.labelColor3And9 || "#ffffff",
      labelFontSize3And9: options.labelFontSize3And9 || "10px",
      labelFont3And9: options.labelFont3And9 || "sans-serif",
      labelBold3And9: options.labelBold3And9 != null ? options.labelBold3And9 : false,
      labelOffsetX3And9: options.labelOffsetX3And9 != null ? options.labelOffsetX3And9 : 5,
      labelOffsetY3And9: options.labelOffsetY3And9 != null ? options.labelOffsetY3And9 : 8,
      labelOpacity3And9: options.labelOpacity3And9 != null ? options.labelOpacity3And9 : 0.7,
      // Background box options for 3 & 9 labels
      labelBoxColor3And9: options.labelBoxColor3And9 || "#000000",
      labelBoxOpacity3And9: options.labelBoxOpacity3And9 != null ? options.labelBoxOpacity3And9 : 0.5,
      labelBoxPaddingX3And9: options.labelBoxPaddingX3And9 != null ? options.labelBoxPaddingX3And9 : 4,
      labelBoxPaddingY3And9: options.labelBoxPaddingY3And9 != null ? options.labelBoxPaddingY3And9 : 2,
      labelBoxRadius3And9: options.labelBoxRadius3And9 != null ? options.labelBoxRadius3And9 : 3
    };

    // Finer sampling steps for smoother shadow terminator curves
    this.PRECISION_LAT = options.precisionLat || 0.25;
    this.PRECISION_LNG = options.precisionLng || 2;

    this.MAP_WIDTH = window.innerWidth || document.documentElement.clientWidth || 1200;
    this.MAP_HEIGHT = window.innerHeight || document.documentElement.clientHeight || 600;
    this.updateScalars();

    // Reliable CDN world topology + local repository cities.json dataset
    this.WORLD_PATHS_URL = "https://cdn.jsdelivr.net/npm/world-atlas@1.1.4/world/50m.json";
    this.CITIES_DATA_URL = this.options.citiesDataUrl;
    this.SVG_NS = "http://www.w3.org/2000/svg";

    this.svg = svg;
    this.isAnimating = false;
    this.cities = [];
    this.animInterval = null;
    this.clockInterval = null;
    this.currDate = date || new Date();
    this.worldData = null;
    this.citiesData = [];

    window.addEventListener("resize", () => {
      const w = window.innerWidth || document.documentElement.clientWidth;
      const h = window.innerHeight || document.documentElement.clientHeight;
      if (w > 0 && h > 0) {
        this.MAP_WIDTH = w;
        this.MAP_HEIGHT = h;
        this.updateScalars();
        this.redrawForResize();
      }
    });
  }

  updateScalars() {
    this.SCALAR_X = this.MAP_WIDTH / 360;
    this.SCALAR_Y = this.MAP_HEIGHT / 180;
    this.PROJECTION_SCALE = this.MAP_WIDTH / 6.25;
  }

  redrawForResize() {
    while (this.svg.firstChild) {
      this.svg.removeChild(this.svg.firstChild);
    }
    this.drawAll();
  }

  createSvgEl(tag, attrs = {}) {
    const el = document.createElementNS(this.SVG_NS, tag);
    Object.keys(attrs).forEach((key) => {
      if (attrs[key] !== null && attrs[key] !== undefined) {
        el.setAttribute(key, attrs[key]);
      }
    });
    return el;
  }

  colorLuminance(hex, lum = 0) {
    let rgb = "#";
    let clean = String(hex).replace(/[^0-9a-f]/gi, "");
    if (clean.length < 6) {
      clean = clean[0] + clean[0] + clean[1] + clean[1] + clean[2] + clean[2];
    }
    for (let i = 0; i < 3; i++) {
      const c = parseInt(clean.substr(i * 2, 2), 16);
      const adj = Math.round(Math.min(Math.max(0, c + c * lum), 255)).toString(16);
      rgb += ("00" + adj).substr(adj.length);
    }
    return rgb;
  }

  getSunPositionObj(date, lat, lng) {
    if (typeof SunCalc !== "undefined" && SunCalc && typeof SunCalc.getPosition === "function") {
      return SunCalc.getPosition(date, lat, lng);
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
    const altitude = Math.asin(
      Math.sin(phi) * Math.sin(dec) + Math.cos(phi) * Math.cos(dec) * Math.cos(H)
    );
    return { altitude };
  }

  isDaylight(objOrLat, lng) {
    if (typeof objOrLat === "object" && objOrLat !== null) {
      return objOrLat.altitude > 0;
    }
    return this.getSunPositionObj(this.currDate, objOrLat, lng).altitude > 0;
  }

  isNorthSun() {
    return this.isDaylight(this.getSunPositionObj(this.currDate, 90, 0));
  }

  getSunriseSunsetLatitude(lng, northSun) {
    const startLat = northSun ? -90 : 90;
    const endLat = northSun ? 90 : -90;
    const delta = northSun ? this.PRECISION_LAT : -this.PRECISION_LAT;
    let lat = startLat;
    while ((delta > 0 && lat <= endLat) || (delta < 0 && lat >= endLat)) {
      if (this.isDaylight(this.getSunPositionObj(this.currDate, lat, lng))) {
        return lat;
      }
      lat += delta;
    }
    return endLat;
  }

  getAllSunPositionsAtLng(lng) {
    let lat = -90;
    let peak = 0;
    let result = [0, 0];
    while (lat < 90) {
      const alt = this.getSunPositionObj(this.currDate, lat, lng).altitude;
      if (alt > peak) {
        peak = alt;
        result = [peak, lat];
      }
      lat += this.PRECISION_LNG;
    }
    return result;
  }

  getSunLatLng() {
    let lng = -180;
    let peak = 0;
    let result = [0, 0];
    while (lng < 180) {
      const alt = this.getAllSunPositionsAtLng(lng);
      if (alt[0] > peak) {
        peak = alt[0];
        result = [alt[1], lng];
      }
      lng += this.PRECISION_LAT;
    }
    return { lat: result[0], lng: result[1] };
  }

  getSunPosition() {
    const latLng = this.getSunLatLng();
    return this.coordToXY([latLng.lat, latLng.lng]);
  }

  wrapLongitude(lng) {
    return (((lng + 180) % 360) + 360) % 360 - 180;
  }

  getSolarHourInfo(offsetHours) {
    const hour24 = (((12 + offsetHours) % 24) + 24) % 24;
    const period = hour24 < 12 ? "AM" : "PM";
    let hour12 = hour24 % 12;
    if (hour12 === 0) {
      hour12 = 12;
    }
    return {
      hour12,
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

  getLabelPosition(mark) {
    const style = this.getLabelGroupStyle(mark.isMajor);
    return { x: mark.x + style.offsetX, y: mark.midY + style.offsetY };
  }

  getLabelBoxRect(labelEl, pos, isMajor) {
    const style = this.getLabelGroupStyle(isMajor);
    let bbox = { width: 0, height: 0 };
    try {
      if (labelEl && typeof labelEl.getBBox === "function") {
        bbox = labelEl.getBBox();
      }
    } catch (e) {
      // Fallback if getBBox fails
    }
    const fontPx = parseFloat(style.fontSize) || (isMajor ? 20 : 10);
    const textWidth = bbox.width > 0 ? bbox.width : fontPx * 2.8;
    const textHeight = bbox.height > 0 ? bbox.height : fontPx * 1.15;
    return {
      x: pos.x - style.boxPadX,
      y: pos.y - textHeight * 0.5 - style.boxPadY,
      width: textWidth + style.boxPadX * 2,
      height: textHeight + style.boxPadY * 2
    };
  }

  getAllSunriseSunsetCoords(northSun) {
    const coords = [];
    for (let lng = -180; lng < 180; lng += this.PRECISION_LNG) {
      coords.push([this.getSunriseSunsetLatitude(lng, northSun), lng]);
    }
    coords.push([this.getSunriseSunsetLatitude(180, northSun), 180]);
    return coords;
  }

  coordToXY(coord) {
    return {
      x: (coord[1] + 180) * this.SCALAR_X,
      y: this.MAP_HEIGHT - (coord[0] + 90) * this.SCALAR_Y
    };
  }

  buildSmoothPathString(points) {
    if (!points || points.length === 0) return "";
    if (points.length === 1) return ` L ${points[0].x.toFixed(2)},${points[0].y.toFixed(2)}`;
    if (points.length === 2) {
      return ` L ${points[0].x.toFixed(2)},${points[0].y.toFixed(2)} L ${points[1].x.toFixed(2)},${points[1].y.toFixed(2)}`;
    }
    let d = ` L ${points[0].x.toFixed(2)},${points[0].y.toFixed(2)}`;
    for (let i = 0; i < points.length - 1; i++) {
      const p0 = points[i === 0 ? i : i - 1];
      const p1 = points[i];
      const p2 = points[i + 1];
      const p3 = points[i + 2 < points.length ? i + 2 : i + 1];

      const cp1x = p1.x + (p2.x - p0.x) / 6;
      const cp1y = p1.y + (p2.y - p0.y) / 6;
      const cp2x = p2.x - (p3.x - p1.x) / 6;
      const cp2y = p2.y - (p3.y - p1.y) / 6;

      d += ` C ${cp1x.toFixed(2)},${cp1y.toFixed(2)} ${cp2x.toFixed(2)},${cp2y.toFixed(2)} ${p2.x.toFixed(2)},${p2.y.toFixed(2)}`;
    }
    return d;
  }

  getPath(northSun) {
    return this.getAllSunriseSunsetCoords(northSun).map((val) => this.coordToXY(val));
  }

  getPathString(northSun) {
    const yStart = !northSun ? 0 : this.MAP_HEIGHT;
    const path = this.getPath(northSun);
    return `M 0 ${yStart}${this.buildSmoothPathString(path)} L ${this.MAP_WIDTH}, ${yStart} L 0, ${yStart}`;
  }

  createDefs() {
    const defs = this.createSvgEl("defs");

    const bgGrad = this.createSvgEl("linearGradient", {
      id: "gradient",
      x1: "0%",
      y1: "0%",
      x2: "100%",
      y2: "0%"
    });
    bgGrad.appendChild(this.createSvgEl("stop", { offset: "0%", "stop-color": this.options.bgColorLeft }));
    bgGrad.appendChild(this.createSvgEl("stop", { offset: "100%", "stop-color": this.options.bgColorRight }));
    defs.appendChild(bgGrad);

    const landGrad = this.createSvgEl("linearGradient", {
      id: "landGradient",
      x1: "0%",
      y1: "0%",
      x2: "100%",
      y2: "0%"
    });
    landGrad.appendChild(this.createSvgEl("stop", {
      offset: "0%",
      "stop-color": this.colorLuminance(this.options.bgColorLeft, -0.5)
    }));
    landGrad.appendChild(this.createSvgEl("stop", {
      offset: "100%",
      "stop-color": this.colorLuminance(this.options.bgColorRight, -0.5)
    }));
    defs.appendChild(landGrad);

    const radialGrad = this.createSvgEl("radialGradient", { id: "radialGradient" });
    const stops = [
      { offset: "0%", opacity: this.options.sunOpacity },
      { offset: "40%", opacity: this.options.sunOpacity * 0.6 },
      { offset: "60%", opacity: this.options.sunOpacity * 0.3 },
      { offset: "80%", opacity: this.options.sunOpacity * 0.08 },
      { offset: "100%", opacity: 0 }
    ];
    stops.forEach((s) => {
      radialGrad.appendChild(this.createSvgEl("stop", {
        offset: s.offset,
        "stop-opacity": s.opacity,
        "stop-color": "rgb(255, 255, 150)"
      }));
    });
    defs.appendChild(radialGrad);

    this.svg.appendChild(defs);
  }

  drawSVG() {
    this.svg.setAttribute("width", this.MAP_WIDTH);
    this.svg.setAttribute("height", this.MAP_HEIGHT);
    this.svg.setAttribute("viewBox", `0 0 ${this.MAP_WIDTH} ${this.MAP_HEIGHT}`);
    this.svg.appendChild(this.createSvgEl("rect", {
      width: this.MAP_WIDTH,
      height: this.MAP_HEIGHT,
      fill: "url(#gradient)"
    }));
  }

  drawSun() {
    const xy = this.getSunPosition();
    const wrapX = xy.x < 200 ? xy.x + this.MAP_WIDTH : (xy.x > this.MAP_WIDTH - 200 ? xy.x - this.MAP_WIDTH : -9999);
    const wrapOpacity = wrapX === -9999 ? 0 : 1;

    this.svg.appendChild(this.createSvgEl("circle", {
      cx: xy.x,
      cy: xy.y,
      id: "sun",
      r: 200,
      opacity: 1,
      fill: "url(#radialGradient)"
    }));

    this.svg.appendChild(this.createSvgEl("circle", {
      cx: wrapX === -9999 ? xy.x : wrapX,
      cy: xy.y,
      id: "sun-wrap",
      r: 200,
      opacity: wrapOpacity,
      fill: "url(#radialGradient)"
    }));
  }

  drawPath() {
    this.svg.appendChild(this.createSvgEl("path", {
      id: "nightPath",
      fill: "rgb(0,0,0)",
      "fill-opacity": this.options.shadowOpacity,
      d: this.getPathString(this.isNorthSun())
    }));
  }

  drawEquator() {
    const startPoint = this.coordToXY([0, -180]);
    const endPoint = this.coordToXY([0, 180]);
    this.svg.appendChild(this.createSvgEl("line", {
      id: "equator",
      x1: startPoint.x,
      y1: startPoint.y,
      x2: endPoint.x,
      y2: endPoint.y,
      stroke: "#ffffff",
      "stroke-opacity": 0.3,
      "stroke-width": 1
    }));
  }

  drawParallels() {
    const parallels = [
      { lat: 23.5, id: "tropic-cancer" },
      { lat: -23.5, id: "tropic-capricorn" },
      { lat: 66.5, id: "arctic-circle" },
      { lat: -66.5, id: "antarctic-circle" }
    ];

    parallels.forEach((p) => {
      const startPoint = this.coordToXY([p.lat, -180]);
      const endPoint = this.coordToXY([p.lat, 180]);
      this.svg.appendChild(this.createSvgEl("line", {
        id: p.id,
        class: "latitude-line",
        x1: startPoint.x,
        y1: startPoint.y,
        x2: endPoint.x,
        y2: endPoint.y,
        stroke: "#ffffff",
        "stroke-opacity": 0.2,
        "stroke-width": 1,
        "stroke-dasharray": "2, 4"
      }));
    });
  }

  getThreeHourMarks() {
    const sunLng = this.getSunLatLng().lng;
    const marks = [];
    const midY = this.MAP_HEIGHT / 2;
    for (let i = 0; i < 8; i++) {
      const offsetDeg = (i - 4) * 45;
      const offsetHours = offsetDeg / 15;
      const hourInfo = this.getSolarHourInfo(offsetHours);
      const lng = this.wrapLongitude(sunLng + offsetDeg);
      const topPoint = this.coordToXY([90, lng]);
      const bottomPoint = this.coordToXY([-90, lng]);
      marks.push({
        index: i,
        offsetHours,
        hour12: hourInfo.hour12,
        isMajor: hourInfo.isMajor,
        label: hourInfo.label,
        lng,
        id: `hour-line-${i}`,
        boxId: `hour-label-box-${i}`,
        labelId: `hour-label-${i}`,
        x: topPoint.x,
        y1: topPoint.y,
        y2: bottomPoint.y,
        midY
      });
    }
    return marks;
  }

  drawThreeHourLines() {
    const marks = this.getThreeHourMarks();
    marks.forEach((m) => {
      const style = this.getLabelGroupStyle(m.isMajor);
      this.svg.appendChild(this.createSvgEl("line", {
        id: m.id,
        class: "three-hour-line",
        "data-solar-offset": m.offsetHours,
        x1: m.x,
        y1: m.y1,
        x2: m.x,
        y2: m.y2,
        stroke: "#ff0000",
        "stroke-opacity": 0.5,
        "stroke-width": 2,
        "stroke-dasharray": m.isMajor ? null : "2, 4"
      }));

      const pos = this.getLabelPosition(m);
      const boxEl = this.createSvgEl("rect", {
        id: m.boxId,
        class: "three-hour-label-box",
        fill: style.boxColor,
        "fill-opacity": style.boxOpacity,
        rx: style.boxRadius,
        ry: style.boxRadius,
        "pointer-events": "none"
      });
      this.svg.appendChild(boxEl);

      const labelEl = this.createSvgEl("text", {
        id: m.labelId,
        class: "three-hour-label",
        x: pos.x,
        y: pos.y,
        dy: "0.35em",
        fill: style.color,
        "fill-opacity": style.opacity,
        "font-size": style.fontSize,
        "font-family": style.fontFamily,
        "font-weight": style.fontWeight,
        "pointer-events": "none"
      });
      labelEl.textContent = m.label;
      this.svg.appendChild(labelEl);

      const rect = this.getLabelBoxRect(labelEl, pos, m.isMajor);
      boxEl.setAttribute("x", rect.x);
      boxEl.setAttribute("y", rect.y);
      boxEl.setAttribute("width", rect.width);
      boxEl.setAttribute("height", rect.height);
    });

    this.shuffleElements();
  }

  redrawThreeHourLines() {
    this.svg.querySelectorAll(".three-hour-line, .three-hour-label-box, .three-hour-label")
      .forEach((el) => el.remove());
    this.drawThreeHourLines();
  }

  buildGeoPathString(geoJson, width, height) {
    const coordsToXY = ([lng, lat]) => [
      ((lng + 180) / 360) * width,
      height - ((lat + 90) / 180) * height
    ];

    const ringToPath = (ring) => {
      if (!ring || !ring.length) return "";
      let d = "";
      for (let i = 0; i < ring.length; i++) {
        if (i > 0 && Math.abs(ring[i][0] - ring[i - 1][0]) > 180) {
          const [x, y] = coordsToXY(ring[i]);
          d += ` M ${x.toFixed(2)},${y.toFixed(2)}`;
          continue;
        }
        const [x, y] = coordsToXY(ring[i]);
        d += (i === 0 ? "M " : " L ") + `${x.toFixed(2)},${y.toFixed(2)}`;
      }
      return d + " Z";
    };

    const geomToPath = (geom) => {
      if (!geom) return "";
      if (geom.type === "Polygon") {
        return geom.coordinates.map(ringToPath).join(" ");
      }
      if (geom.type === "MultiPolygon") {
        return geom.coordinates.map((poly) => poly.map(ringToPath).join(" ")).join(" ");
      }
      if (geom.type === "Feature") {
        return geomToPath(geom.geometry);
      }
      if (geom.type === "FeatureCollection") {
        return geom.features.map(geomToPath).join(" ");
      }
      if (geom.type === "GeometryCollection") {
        return geom.geometries.map(geomToPath).join(" ");
      }
      return "";
    };

    return geomToPath(geoJson);
  }

  drawLand() {
    const existing = this.svg.querySelector("#land-group");
    if (existing) existing.remove();

    const baseHeight = this.MAP_WIDTH / 2;
    const scaleY = this.MAP_HEIGHT / baseHeight;
    let dAttr = "";

    if (this.worldData && typeof topojson !== "undefined" && topojson && this.worldData.objects && this.worldData.objects.land) {
      const feature = topojson.feature(this.worldData, this.worldData.objects.land);
      if (typeof d3 !== "undefined" && d3 && d3.geo && typeof d3.geo.equirectangular === "function") {
        const projection = d3.geo.equirectangular()
          .scale(this.PROJECTION_SCALE)
          .translate([this.MAP_WIDTH / 2, baseHeight / 2])
          .precision(0.1);
        const worldPath = d3.geo.path().projection(projection);
        dAttr = worldPath(feature) || "";
      } else {
        dAttr = this.buildGeoPathString(feature, this.MAP_WIDTH, baseHeight);
      }
    }

    const group = this.createSvgEl("g", {
      id: "land-group",
      transform: `scale(1, ${scaleY})`
    });
    group.appendChild(this.createSvgEl("path", {
      id: "land",
      fill: "url(#landGradient)",
      d: dAttr
    }));
    this.svg.appendChild(group);
    this.shuffleElements();
  }

  getCityOpacity(coord) {
    return this.isDaylight(this.getSunPositionObj(this.currDate, coord[0], coord[1])) ? 0 : 1;
  }

  getCityRadius(population) {
    if (population < 100000) return 0.25;
    if (population < 500000) return 0.4;
    if (population < 1000000) return 0.6;
    if (population < 5000000) return 0.8;
    if (population < 10000000) return 1;
    return 1.2;
  }

  normalizeExternalCities(raw) {
    const minPop = this.options.minCityPopulation;
    const list = Array.isArray(raw)
      ? raw
      : (raw && Array.isArray(raw.cities) ? raw.cities : (raw && Array.isArray(raw.data) ? raw.data : []));
    const normalized = [];

    for (let i = 0; i < list.length; i++) {
      const item = list[i];
      if (!item) continue;

      if (Array.isArray(item)) {
        const pop = parseInt(item[0], 10) || 0;
        const lat = parseFloat(item[2]);
        const lng = parseFloat(item[3]);
        if (pop > minPop && !Number.isNaN(lat) && !Number.isNaN(lng)) {
          normalized.push([pop, item[1] || "", lat, lng, item[4] || "", item[5] || ""]);
        }
        continue;
      }

      const pop = parseInt(item.population != null ? item.population : item.pop, 10) || 0;
      if (pop <= minPop) continue;

      let lat = parseFloat(item.lat != null ? item.lat : item.latitude);
      let lng = parseFloat(item.lng != null ? item.lng : (item.lon != null ? item.lon : item.longitude));
      if ((Number.isNaN(lat) || Number.isNaN(lng)) && item.loc && Array.isArray(item.loc.coordinates)) {
        lng = parseFloat(item.loc.coordinates[0]);
        lat = parseFloat(item.loc.coordinates[1]);
      }
      if (Number.isNaN(lat) || Number.isNaN(lng)) continue;

      const name = item.name || item.city || item.city_ascii || "";
      const admin = item.adminCode || item.admin1 || item.admin_name || item.state || "";
      const country = item.country || item.iso2 || "";
      normalized.push([pop, name, lat, lng, admin, country]);
    }

    normalized.sort((a, b) => b[0] - a[0]);
    return normalized;
  }

  async loadCitiesData() {
    try {
      const res = await fetch(this.CITIES_DATA_URL, { cache: "no-store" });
      if (!res.ok) {
        throw new Error(`HTTP ${res.status} loading ${this.CITIES_DATA_URL}`);
      }
      const payload = await res.json();
      const filtered = this.normalizeExternalCities(payload);
      if (filtered.length > 0) {
        this.citiesData = filtered;
        this.drawCities();
      }
    } catch (e) {
      console.warn("Could not load local cities data:", e);
    }
  }

  drawCities() {
    const existingGroup = this.svg.querySelector("#city-lights");
    if (existingGroup) existingGroup.remove();
    this.cities = [];

    const data = Array.isArray(this.citiesData) ? this.citiesData : [];
    const group = this.createSvgEl("g", { id: "city-lights" });
    const frag = document.createDocumentFragment();

    data.forEach((val, i) => {
      const coords = [parseFloat(val[2]), parseFloat(val[3])];
      if (Number.isNaN(coords[0]) || Number.isNaN(coords[1])) return;

      const pop = parseInt(val[0], 10) || 0;
      if (pop <= this.options.minCityPopulation) return;

      const xy = this.coordToXY(coords);
      const id = `city${i}`;
      const opacity = this.getCityOpacity(coords);
      const radius = this.getCityRadius(pop);

      const circleEl = this.createSvgEl("circle", {
        cx: xy.x.toFixed(2),
        cy: xy.y.toFixed(2),
        id,
        class: "city-light",
        r: radius,
        opacity: opacity * this.options.lightsOpacity,
        fill: this.options.lightsColor
      });
      frag.appendChild(circleEl);

      this.cities.push({
        title: val[1],
        admin: val[4],
        country: val[5],
        latlng: coords,
        xy,
        population: pop,
        id,
        opacity,
        el: circleEl
      });
    });

    group.appendChild(frag);
    this.svg.appendChild(group);
    this.shuffleElements();
  }

  searchCities(str) {
    const query = String(str || "").toLowerCase();
    return this.cities
      .filter((val) => String(val.title || "").toLowerCase().indexOf(query) === 0)
      .sort((a, b) => b.population - a.population);
  }

  redrawSun() {
    const xy = this.getSunPosition();
    const wrapX = xy.x < 200 ? xy.x + this.MAP_WIDTH : (xy.x > this.MAP_WIDTH - 200 ? xy.x - this.MAP_WIDTH : -9999);
    const wrapOpacity = wrapX === -9999 ? 0 : 1;

    const sunEl = this.svg.querySelector("#sun");
    if (sunEl) {
      sunEl.setAttribute("cx", xy.x);
      sunEl.setAttribute("cy", xy.y);
    }

    const wrapEl = this.svg.querySelector("#sun-wrap");
    if (wrapEl) {
      wrapEl.setAttribute("cx", wrapX === -9999 ? xy.x : wrapX);
      wrapEl.setAttribute("cy", xy.y);
      wrapEl.setAttribute("opacity", wrapOpacity);
    }
  }

  redrawCities() {
    for (let i = 0; i < this.cities.length; i++) {
      const city = this.cities[i];
      const opacity = this.getCityOpacity(city.latlng);
      if (city.opacity !== opacity) {
        city.opacity = opacity;
        if (city.el) {
          city.el.setAttribute("opacity", this.options.lightsOpacity * opacity);
        }
      }
    }
  }

  redrawPath() {
    const nightPath = this.svg.querySelector("#nightPath");
    if (nightPath) {
      nightPath.setAttribute("d", this.getPathString(this.isNorthSun()));
    }
  }

  redrawAll(increment = 15) {
    this.currDate = new Date(this.currDate.getTime() + increment * 60000);
    this.redrawPath();
    this.redrawSun();
    this.redrawCities();
    this.redrawThreeHourLines();
  }

  drawAll() {
    this.drawSVG();
    this.createDefs();
    this.drawLand();
    this.drawEquator();
    this.drawParallels();
    this.drawThreeHourLines();
    this.drawPath();
    this.drawSun();
    this.drawCities();
  }

  shuffleElements() {
    const landGroup = this.svg.querySelector("#land-group");
    const cityLights = this.svg.querySelector("#city-lights");
    const nightPath = this.svg.querySelector("#nightPath");
    const equator = this.svg.querySelector("#equator");
    const sun = this.svg.querySelector("#sun");
    const sunWrap = this.svg.querySelector("#sun-wrap");

    if (landGroup && nightPath) this.svg.insertBefore(landGroup, nightPath);
    if (cityLights && nightPath) this.svg.insertBefore(cityLights, nightPath);
    if (sun && landGroup) this.svg.insertBefore(sun, landGroup);
    if (sunWrap && landGroup) this.svg.insertBefore(sunWrap, landGroup);

    if (nightPath) {
      const anchor = nightPath.nextSibling;
      if (equator) {
        this.svg.insertBefore(equator, anchor);
      }
      this.svg.querySelectorAll(".latitude-line").forEach((latLine) => {
        this.svg.insertBefore(latLine, anchor);
      });
    }

    this.svg.querySelectorAll(".three-hour-line, .three-hour-label-box, .three-hour-label").forEach((el) => {
      this.svg.appendChild(el);
    });
  }

  animate(increment = 0) {
    if (!this.isAnimating) {
      this.isAnimating = true;
      this.animInterval = setInterval(() => {
        this.redrawAll(increment);
        document.dispatchEvent(new CustomEvent("update-date-time", { detail: this.currDate }));
      }, this.options.tickDur);
    }
  }

  stop() {
    this.isAnimating = false;
    clearInterval(this.animInterval);
  }

  init() {
    this.drawAll();

    // Load detailed 50m world map from CDN
    fetch(this.WORLD_PATHS_URL)
      .then((res) => (res.ok ? res.json() : null))
      .then((world) => {
        if (world) {
          this.worldData = world;
          this.drawLand();
        }
      })
      .catch(() => {});

    // Load cities from local ./cities.json
    this.loadCitiesData();

    this.clockInterval = setInterval(() => {
      if (this.isAnimating) return;
      this.currDate = new Date();
      this.redrawPath();
      this.redrawSun();
      this.redrawCities();
      this.redrawThreeHourLines();
      document.dispatchEvent(new CustomEvent("update-date-time", { detail: this.currDate }));
    }, 10000);
  }
}

function updateDateTime(date) {
  const d = date instanceof Date ? date : new Date(date);
  const timeEl = document.querySelector(".curr-time span");
  const dateEl = document.querySelector(".curr-date span");

  if (typeof moment !== "undefined" && moment) {
    if (timeEl) timeEl.textContent = moment(d).format("HH:mm");
    if (dateEl) dateEl.textContent = moment(d).format("DD MMM");
    return;
  }

  if (timeEl) {
    timeEl.textContent = d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hour12: false });
  }
  if (dateEl) {
    dateEl.textContent = d.toLocaleDateString("en-GB", { day: "2-digit", month: "short" });
  }
}

document.addEventListener("DOMContentLoaded", () => {
  const svg = document.getElementById("daylight-map") || document.querySelector(".container svg");
  if (!svg) return;

  const map = new DaylightMap(svg, new Date());
  map.init();
  updateDateTime(map.currDate);

  document.addEventListener("update-date-time", () => {
    updateDateTime(map.currDate);
  });

  document.querySelectorAll(".toggle-btn").forEach((el) => {
    el.addEventListener("click", (e) => {
      e.preventDefault();
      el.classList.toggle("active");
    });
  });

  document.querySelectorAll(".js-skip").forEach((el) => {
    el.addEventListener("click", (e) => {
      e.preventDefault();
      map.stop();
      document.querySelectorAll(".js-animate").forEach((btn) => btn.classList.remove("animating"));
      const skipMins = parseInt(el.getAttribute("data-skip"), 10) || 0;
      map.redrawAll(skipMins);
      updateDateTime(map.currDate);
    });
  });

  document.querySelectorAll(".js-animate").forEach((el) => {
    el.addEventListener("click", (e) => {
      e.preventDefault();
      if (el.classList.contains("animating")) {
        el.classList.remove("animating");
        map.stop();
      } else {
        el.classList.add("animating");
        map.animate(10);
      }
    });
  });
});
