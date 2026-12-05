class DaylightMap {
  constructor(svg, date, options = {}) {
    if (!(typeof SunCalc !== "undefined" && SunCalc !== null && typeof $ !== "undefined" && $ !== null && typeof d3 !== "undefined" && d3 !== null)) {
      throw new Error("Unmet dependency (requires d3.js, jQuery, SunCalc)");
    }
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

    this.PRECISION_LAT = 1;
    this.PRECISION_LNG = 10;

    // Use dynamic window dimensions to match any screen aspect ratio
    this.MAP_WIDTH = window.innerWidth;
    this.MAP_HEIGHT = window.innerHeight;
    this.updateScalars();

    this.WORLD_PATHS_URL = "https://unpkg.com/world-atlas@1.1.4/world/50m.json";
    this.CITIES_DATA_URL = "https://s3-us-west-2.amazonaws.com/s.cdpn.io/215059/cities-200000.json";

    this.svg = svg;
    this.isAnimating = false;
    this.cities = [];
    this.animInterval = null;
    this.currDate = date || new Date();
    this.worldData = null;
    this.citiesData = null;

    this.lineFunction = d3.svg.line()
      .x((d) => d.x)
      .y((d) => d.y)
      .interpolate("basis");

    // Automatic resize listener to scale everything on the fly
    window.addEventListener("resize", () => {
      this.MAP_WIDTH = window.innerWidth;
      this.MAP_HEIGHT = window.innerHeight;
      this.updateScalars();
      this.redrawForResize();
    });
  }

  updateScalars() {
    this.SCALAR_X = this.MAP_WIDTH / 360;
    this.SCALAR_Y = this.MAP_HEIGHT / 180;
    this.PROJECTION_SCALE = this.MAP_WIDTH / 6.25;
  }

  redrawForResize() {
    d3.select(this.svg).selectAll("*").remove();
    this.drawAll();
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

  isDaylight(obj) {
    return obj.altitude > 0;
  }

  isNorthSun() {
    return this.isDaylight(SunCalc.getPosition(this.currDate, 90, 0));
  }

  getSunriseSunsetLatitude(lng, northSun) {
    let startLat;
    let endLat;
    let delta;
    if (northSun) {
      startLat = -90;
      endLat = 90;
      delta = this.PRECISION_LAT;
    } else {
      startLat = 90;
      endLat = -90;
      delta = -this.PRECISION_LAT;
    }

    let lat = startLat;
    while (lat !== endLat) {
      if (this.isDaylight(SunCalc.getPosition(this.currDate, lat, lng))) {
        return lat;
      }
      lat += delta;
    }
    return lat;
  }

  getAllSunPositionsAtLng(lng) {
    let lat = -90;
    let peak = 0;
    let result = [];
    while (lat < 90) {
      const alt = SunCalc.getPosition(this.currDate, lat, lng).altitude;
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
    const wrapped = (((lng + 180) % 360) + 360) % 360 - 180;
    return wrapped;
  }

  // Returns hour12 (1..12) and formatted label ("12 AM", "3 PM", etc.) relative to 12:00 solar noon
  getSolarHourInfo(offsetHours) {
    const hour24 = (((12 + offsetHours) % 24) + 24) % 24;
    const period = hour24 < 12 ? "AM" : "PM";
    let hour12 = hour24 % 12;
    if (hour12 === 0) {
      hour12 = 12;
    }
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
    } else {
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
  }

  getLabelPosition(mark) {
    const style = this.getLabelGroupStyle(mark.isMajor);
    return { x: mark.x + style.offsetX, y: mark.midY + style.offsetY };
  }

  getLabelBoxRect(labelEl, pos, isMajor) {
    const style = this.getLabelGroupStyle(isMajor);
    let bbox = { width: 0, height: 0 };
    try {
      const node = labelEl && typeof labelEl.node === "function" ? labelEl.node() : labelEl;
      if (node && typeof node.getBBox === "function") {
        bbox = node.getBBox();
      }
    } catch (e) {
      // Fallback if getBBox fails on unrendered element
    }
    const fontPx = parseFloat(style.fontSize) || (isMajor ? 20 : 10);
    const textWidth = bbox.width > 0 ? bbox.width : fontPx * 2.8;
    const textHeight = bbox.height > 0 ? bbox.height : fontPx * 1.15;
    const width = textWidth + style.boxPadX * 2;
    const height = textHeight + style.boxPadY * 2;
    const x = pos.x - style.boxPadX;
    const y = pos.y - textHeight * 0.5 - style.boxPadY;
    return { x: x, y: y, width: width, height: height };
  }

  applyLabelBoxStyle(boxSelection, isMajor) {
    const style = this.getLabelGroupStyle(isMajor);
    boxSelection
      .attr("fill", style.boxColor)
      .attr("fill-opacity", style.boxOpacity)
      .attr("rx", style.boxRadius)
      .attr("ry", style.boxRadius)
      .attr("pointer-events", "none");
  }

  getAllSunriseSunsetCoords(northSun) {
    let lng = -180;
    const coords = [];
    while (lng < 180) {
      coords.push([this.getSunriseSunsetLatitude(lng, northSun), lng]);
      lng += this.PRECISION_LNG;
    }

    coords.push([this.getSunriseSunsetLatitude(180, northSun), 180]);
    return coords;
  }

  coordToXY(coord) {
    const x = (coord[1] + 180) * this.SCALAR_X;
    const y = this.MAP_HEIGHT - (coord[0] + 90) * this.SCALAR_Y;
    return { x: x, y: y };
  }

  getCityOpacity(coord) {
    if (SunCalc.getPosition(this.currDate, coord[0], coord[1]).altitude > 0) {
      return 0;
    }
    return 1;
  }

  getCityRadius(population) {
    if (population < 100000) {
      return 0.2;
    } else if (population < 500000) {
      return 0.4;
    } else if (population < 1000000) {
      return 0.6;
    } else if (population < 5000000) {
      return 0.8;
    } else if (population < 10000000) {
      return 1;
    } else {
      return 1.2;
    }
  }

  getPath(northSun) {
    const path = [];
    const coords = this.getAllSunriseSunsetCoords(northSun);
    coords.forEach((val) => {
      path.push(this.coordToXY(val));
    });
    return path;
  }

  getPathString(northSun) {
    const yStart = !northSun ? 0 : this.MAP_HEIGHT;
    let pathStr = `M 0 ${yStart}`;
    const path = this.getPath(northSun);
    pathStr += this.lineFunction(path);

    pathStr += ` L ${this.MAP_WIDTH}, ${yStart} `;
    pathStr += ` L 0, ${yStart} `;
    return pathStr;
  }

  createDefs() {
    d3.select(this.svg)
      .append("defs")
      .append("linearGradient")
      .attr("id", "gradient")
      .attr("x1", "0%")
      .attr("y1", "0%")
      .attr("x2", "100%")
      .attr("y2", "0%");

    d3.select("#gradient")
      .append("stop")
      .attr("offset", "0%")
      .attr("stop-color", this.options.bgColorLeft);

    d3.select("#gradient")
      .append("stop")
      .attr("offset", "100%")
      .attr("stop-color", this.options.bgColorRight);

    d3.select(this.svg)
      .select("defs")
      .append("linearGradient")
      .attr("id", "landGradient")
      .attr("x1", "0%")
      .attr("y1", "0%")
      .attr("x2", "100%")
      .attr("y2", "0%");

    d3.select("#landGradient")
      .append("stop")
      .attr("offset", "0%")
      .attr("stop-color", this.colorLuminance(this.options.bgColorLeft, -0.5));

    d3.select("#landGradient")
      .append("stop")
      .attr("offset", "100%")
      .attr("stop-color", this.colorLuminance(this.options.bgColorRight, -0.5));

    d3.select(this.svg)
      .select("defs")
      .append("radialGradient")
      .attr("id", "radialGradient");

    // Smooth multi-stop falloff to eliminate the harsh outer ring edge
    const stops = [
      { offset: "0%", opacity: this.options.sunOpacity },
      { offset: "40%", opacity: this.options.sunOpacity * 0.6 },
      { offset: "60%", opacity: this.options.sunOpacity * 0.3 },
      { offset: "80%", opacity: this.options.sunOpacity * 0.08 },
      { offset: "100%", opacity: 0 }
    ];

    stops.forEach((s) => {
      d3.select("#radialGradient")
        .append("stop")
        .attr("offset", s.offset)
        .attr("stop-opacity", s.opacity)
        .attr("stop-color", "rgb(255, 255, 150)");
    });
  }

  drawSVG() {
    d3.select(this.svg)
      .attr("width", this.MAP_WIDTH)
      .attr("height", this.MAP_HEIGHT)
      .attr("viewBox", `0 0 ${this.MAP_WIDTH} ${this.MAP_HEIGHT}`)
      .append("rect")
      .attr("width", this.MAP_WIDTH)
      .attr("height", this.MAP_HEIGHT)
      .attr("fill", "url(#gradient)");
  }

  drawSun() {
    const xy = this.getSunPosition();
    const wrapX = xy.x < 200 ? xy.x + this.MAP_WIDTH : (xy.x > this.MAP_WIDTH - 200 ? xy.x - this.MAP_WIDTH : -9999);
    const wrapOpacity = wrapX === -9999 ? 0 : 1;

    // Primary sun
    d3.select(this.svg)
      .append("circle")
      .attr("cx", xy.x)
      .attr("cy", xy.y)
      .attr("id", "sun")
      .attr("r", 200)
      .attr("opacity", 1)
      .attr("fill", "url(#radialGradient)");

    // Wrapped clone sun for edge-crossing
    d3.select(this.svg)
      .append("circle")
      .attr("cx", wrapX === -9999 ? xy.x : wrapX)
      .attr("cy", xy.y)
      .attr("id", "sun-wrap")
      .attr("r", 200)
      .attr("opacity", wrapOpacity)
      .attr("fill", "url(#radialGradient)");
  }

  drawPath() {
    const path = this.getPathString(this.isNorthSun());
    d3.select(this.svg)
      .append("path")
      .attr("id", "nightPath")
      .attr("fill", "rgb(0,0,0)")
      .attr("fill-opacity", this.options.shadowOpacity)
      .attr("d", path);
  }

  drawEquator() {
    const startPoint = this.coordToXY([0, -180]);
    const endPoint = this.coordToXY([0, 180]);

    d3.select(this.svg)
      .append("line")
      .attr("id", "equator")
      .attr("x1", startPoint.x)
      .attr("y1", startPoint.y)
      .attr("x2", endPoint.x)
      .attr("y2", endPoint.y)
      .attr("stroke", "#ffffff")
      .attr("stroke-opacity", 0.3)
      .attr("stroke-width", 1);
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

      d3.select(this.svg)
        .append("line")
        .attr("id", p.id)
        .attr("class", "latitude-line")
        .attr("x1", startPoint.x)
        .attr("y1", startPoint.y)
        .attr("x2", endPoint.x)
        .attr("y2", endPoint.y)
        .attr("stroke", "#ffffff")
        .attr("stroke-opacity", 0.2)
        .attr("stroke-width", 1)
        .attr("stroke-dasharray", "2, 4");
    });
  }

  // 8 solar 3-hour marks (every 45° of longitude) anchored to the sun's current longitude
  getThreeHourMarks() {
    const sunLng = this.getSunLatLng().lng;
    const marks = [];
    const midY = this.MAP_HEIGHT / 2;
    let i = 0;
    while (i < 8) {
      const offsetDeg = (i - 4) * 45;
      const offsetHours = offsetDeg / 15;
      const hourInfo = this.getSolarHourInfo(offsetHours);
      const lng = this.wrapLongitude(sunLng + offsetDeg);
      const topPoint = this.coordToXY([90, lng]);
      const bottomPoint = this.coordToXY([-90, lng]);
      marks.push({
        index: i,
        offsetHours: offsetHours,
        hour12: hourInfo.hour12,
        isMajor: hourInfo.isMajor,
        label: hourInfo.label,
        lng: lng,
        id: `hour-line-${i}`,
        boxId: `hour-label-box-${i}`,
        labelId: `hour-label-${i}`,
        x: topPoint.x,
        y1: topPoint.y,
        y2: bottomPoint.y,
        midY: midY
      });
      i++;
    }
    return marks;
  }

  applyLineStyle(selection, isMajor) {
    selection
      .attr("stroke", "#ff0000")
      .attr("stroke-opacity", 0.5)
      .attr("stroke-width", isMajor ? 2 : 2)
      .attr("stroke-dasharray", isMajor ? null : "2, 4");
  }

  applyLabelStyle(selection, isMajor) {
    const style = this.getLabelGroupStyle(isMajor);
    selection
      .attr("fill", style.color)
      .attr("fill-opacity", style.opacity)
      .attr("font-size", style.fontSize)
      .attr("font-family", style.fontFamily)
      .attr("font-weight", style.fontWeight)
      .attr("pointer-events", "none");
  }

  drawThreeHourLines() {
    const marks = this.getThreeHourMarks();

    marks.forEach((m) => {
      const lineEl = d3.select(this.svg)
        .append("line")
        .attr("id", m.id)
        .attr("class", "three-hour-line")
        .attr("data-solar-offset", m.offsetHours)
        .attr("x1", m.x)
        .attr("y1", m.y1)
        .attr("x2", m.x)
        .attr("y2", m.y2);

      this.applyLineStyle(lineEl, m.isMajor);

      const pos = this.getLabelPosition(m);
      const boxEl = d3.select(this.svg)
        .append("rect")
        .attr("id", m.boxId)
        .attr("class", "three-hour-label-box");
      this.applyLabelBoxStyle(boxEl, m.isMajor);

      const labelEl = d3.select(this.svg)
        .append("text")
        .attr("id", m.labelId)
        .attr("class", "three-hour-label")
        .attr("x", pos.x)
        .attr("y", pos.y)
        .attr("dy", "0.35em")
        .text(m.label);

      this.applyLabelStyle(labelEl, m.isMajor);

      const rect = this.getLabelBoxRect(labelEl, pos, m.isMajor);
      boxEl
        .attr("x", rect.x)
        .attr("y", rect.y)
        .attr("width", rect.width)
        .attr("height", rect.height);
    });

    this.shuffleElements();
  }

  redrawThreeHourLines(animate = false) {
    const lines = d3.select(this.svg).selectAll(".three-hour-line");
    const labels = d3.select(this.svg).selectAll(".three-hour-label");
    if (lines.empty() || lines[0].length !== 8 || labels.empty() || labels[0].length !== 8) {
      d3.select(this.svg).selectAll(".three-hour-line, .three-hour-label-box, .three-hour-label").remove();
      this.drawThreeHourLines();
      return;
    }

    const marks = this.getThreeHourMarks();
    marks.forEach((m) => {
      const el = d3.select(`#${m.id}`);
      const labelEl = d3.select(`#${m.labelId}`);
      if (el.empty() || labelEl.empty()) {
        d3.select(this.svg).selectAll(".three-hour-line, .three-hour-label-box, .three-hour-label").remove();
        this.drawThreeHourLines();
        return;
      }

      this.applyLineStyle(el, m.isMajor);
      this.applyLabelStyle(labelEl, m.isMajor);

      const curX = parseFloat(el.attr("x1"));
      const wrappedJump = Math.abs(m.x - curX) > this.MAP_WIDTH * 0.5;

      const pos = this.getLabelPosition(m);
      labelEl.text(m.label);

      let boxEl = d3.select(`#${m.boxId}`);
      if (boxEl.empty()) {
        boxEl = d3.select(this.svg)
          .append("rect")
          .attr("id", m.boxId)
          .attr("class", "three-hour-label-box");
      }
      this.applyLabelBoxStyle(boxEl, m.isMajor);
      const rect = this.getLabelBoxRect(labelEl, pos, m.isMajor);

      if (animate && !wrappedJump) {
        el.transition()
          .duration(this.options.tickDur)
          .ease("linear")
          .attr("x1", m.x)
          .attr("y1", m.y1)
          .attr("x2", m.x)
          .attr("y2", m.y2);

        labelEl.transition()
          .duration(this.options.tickDur)
          .ease("linear")
          .attr("x", pos.x)
          .attr("y", pos.y);

        boxEl.transition()
          .duration(this.options.tickDur)
          .ease("linear")
          .attr("x", rect.x)
          .attr("y", rect.y)
          .attr("width", rect.width)
          .attr("height", rect.height);
      } else {
        el.interrupt()
          .attr("x1", m.x)
          .attr("y1", m.y1)
          .attr("x2", m.x)
          .attr("y2", m.y2);

        labelEl.interrupt()
          .attr("x", pos.x)
          .attr("y", pos.y);

        boxEl.interrupt()
          .attr("x", rect.x)
          .attr("y", rect.y)
          .attr("width", rect.width)
          .attr("height", rect.height);
      }
    });

    this.shuffleElements();
  }

  drawLand() {
    const renderLand = (data) => {
      const baseHeight = this.MAP_WIDTH / 2;
      const projection = d3.geo.equirectangular()
        .scale(this.PROJECTION_SCALE)
        .translate([this.MAP_WIDTH / 2, baseHeight / 2])
        .precision(0.1);

      const worldPath = d3.geo.path().projection(projection);

      const scaleY = this.MAP_HEIGHT / baseHeight;

      d3.select(this.svg)
        .append("g")
        .attr("id", "land-group")
        .attr("transform", `scale(1, ${scaleY})`)
        .append("path")
        .attr("id", "land")
        .attr("fill", "url(#landGradient)")
        .datum(topojson.feature(data, data.objects.land))
        .attr("d", worldPath);

      this.shuffleElements();
    };

    if (this.worldData) {
      renderLand(this.worldData);
    } else {
      $.get(this.WORLD_PATHS_URL, (data) => {
        this.worldData = data;
        renderLand(data);
      });
    }
  }

  drawCities() {
    const renderCities = (data) => {
      this.cities = [];
      data.forEach((val, i) => {
        const coords = [parseFloat(val[2]), parseFloat(val[3])];
        const xy = this.coordToXY(coords);
        const id = `city${i}`;
        const opacity = this.getCityOpacity(coords);
        const radius = this.getCityRadius(val[0]);

        d3.select(this.svg)
          .append("circle")
          .attr("cx", xy.x)
          .attr("cy", xy.y)
          .attr("id", id)
          .attr("r", radius)
          .attr("opacity", opacity * this.options.lightsOpacity)
          .attr("fill", this.options.lightsColor);

        this.cities.push({
          title: val[1],
          country: val[5],
          latlng: coords,
          xy: xy,
          population: parseInt(val[0], 10),
          id: id,
          opacity: opacity
        });
      });

      this.shuffleElements();
    };

    if (this.citiesData) {
      renderCities(this.citiesData);
    } else {
      $.get(this.CITIES_DATA_URL, (data) => {
        this.citiesData = data;
        renderCities(data);
      });
    }
  }

  searchCities(str) {
    let cities = _.filter(this.cities, (val) => val.title.toLowerCase().indexOf(str) === 0);
    cities = _.sortBy(cities, (val) => val.population);
    cities.reverse();
    return cities;
  }

  redrawSun(animate) {
    const xy = this.getSunPosition();
    const curX = parseInt(d3.select("#sun").attr("cx"), 10) || xy.x;

    const wrapX = xy.x < 200 ? xy.x + this.MAP_WIDTH : (xy.x > this.MAP_WIDTH - 200 ? xy.x - this.MAP_WIDTH : -9999);
    const wrapOpacity = wrapX === -9999 ? 0 : 1;

    // Animate or jump primary sun
    if (animate && Math.abs(xy.x - curX) < this.MAP_WIDTH * 0.8) {
      d3.select("#sun")
        .transition()
        .duration(this.options.tickDur)
        .ease("linear")
        .attr("cx", xy.x)
        .attr("cy", xy.y);
    } else {
      d3.select("#sun")
        .attr("cx", xy.x)
        .attr("cy", xy.y);
    }

    // Animate or update wrapped sun clone
    const wrapEl = d3.select("#sun-wrap");
    const curWrapX = parseInt(wrapEl.attr("cx"), 10) || (wrapX === -9999 ? xy.x : wrapX);

    if (animate && wrapX !== -9999 && Math.abs(wrapX - curWrapX) < this.MAP_WIDTH * 0.8) {
      wrapEl.transition()
        .duration(this.options.tickDur)
        .ease("linear")
        .attr("cx", wrapX)
        .attr("cy", xy.y)
        .attr("opacity", wrapOpacity);
    } else {
      wrapEl.attr("cx", wrapX === -9999 ? xy.x : wrapX)
        .attr("cy", xy.y)
        .attr("opacity", wrapOpacity);
    }
  }

  redrawCities() {
    this.cities.forEach((val, i) => {
      const opacity = this.getCityOpacity(val.latlng);
      if (val.opacity !== opacity) {
        this.cities[i].opacity = opacity;
        d3.select(`#${val.id}`)
          .transition()
          .duration(this.options.tickDur * 2)
          .attr("opacity", this.options.lightsOpacity * opacity);
      }
    });
  }

  redrawPath(animate) {
    const path = this.getPathString(this.isNorthSun(this.currDate));
    const nightPath = d3.select("#nightPath");
    if (animate) {
      nightPath.transition()
        .duration(this.options.tickDur)
        .ease("linear")
        .attr("d", path);
    } else {
      nightPath.attr("d", path);
    }
  }

  redrawAll(increment = 15, animate = true) {
    this.currDate.setMinutes(this.currDate.getMinutes() + increment);
    this.redrawPath(animate);
    this.redrawSun(animate);
    this.redrawCities();
    this.redrawThreeHourLines(animate);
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
    $("#land-group").insertBefore("#nightPath");
    $("#equator").insertBefore("#nightPath");
    $(".latitude-line").insertBefore("#nightPath");
    $("#sun").insertBefore("#land-group");
    $("#sun-wrap").insertBefore("#land-group");
    $(".three-hour-line").appendTo(this.svg);
    $(".three-hour-label-box").appendTo(this.svg);
    $(".three-hour-label").appendTo(this.svg);
  }

  animate(increment = 0) {
    if (!this.isAnimating) {
      this.isAnimating = true;
      this.animInterval = setInterval(() => {
        this.redrawAll(increment);
        $(document).trigger("update-date-time", this.currDate);
      }, this.options.tickDur);
    }
  }

  stop() {
    this.isAnimating = false;
    clearInterval(this.animInterval);
  }

  init() {
    this.drawAll();

    // Keep time perfectly synced to the actual system clock
    setInterval(() => {
      if (this.isAnimating) {
        return;
      }

      // Sync directly with real system time instead of mutating blindly
      this.currDate = new Date();

      // Redraw without animation to snap to the current minute
      this.redrawPath(false);
      this.redrawSun(false);
      this.redrawCities();
      this.redrawThreeHourLines(false);

      $(document).trigger("update-date-time", this.currDate);
    }, 10000); // Check every 10 seconds (or 1000ms for exact minute changes)
  }
}

function updateDateTime(date) {
  $(".curr-time").find("span").html(moment(date).format("HH:mm"));
  $(".curr-date").find("span").text(moment(date).format("DD MMM"));
}

$(document).ready(() => {
  const svg = document.getElementById("daylight-map");
  const map = new DaylightMap(svg, new Date());
  map.init();

  updateDateTime(map.currDate);

  $(document).on("update-date-time", (date) => {
    updateDateTime(map.currDate);
  });

  $(".toggle-btn").on("click", (e) => {
    e.preventDefault();
    const $el = $(e.currentTarget);
    $el.toggleClass("active");
  });

  $(".js-skip").on("click", (e) => {
    e.preventDefault();
    const $el = $(e.currentTarget);
    let animate = false;
    map.stop();
    $(".js-animate").removeClass("animating");

    if ($el.attr("data-animate")) {
      animate = true;
    }
    map.redrawAll(parseInt($el.attr("data-skip"), 10), animate);
    updateDateTime(map.currDate);
  });

  $(".js-animate").on("click", (e) => {
    const $el = $(e.currentTarget);
    e.preventDefault();
    if ($el.hasClass("animating")) {
      $el.removeClass("animating");
      map.stop();
    } else {
      $el.addClass("animating");
      map.animate(10);
    }
  });
});