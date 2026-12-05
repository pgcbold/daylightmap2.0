class DaylightMap {
  constructor(svg, date, options = {}) {
    if (
      !(
        typeof SunCalc !== "undefined" &&
        SunCalc !== null &&
        typeof $ !== "undefined" &&
        $ !== null &&
        typeof d3 !== "undefined" &&
        d3 !== null
      )
    ) {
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

    this.WORLD_PATHS_URL = "https://jsdelivr.net";
    this.WORLD_PATHS_ALT = "https://unpkg.com";

    this.svg = svg;
    this.isAnimating = false;
    this.cities = new Array();
    this.animInterval = null;
    this.currDate = date || new Date();
    this.worldData = null;
    this.citiesData = new Array();

    this.lineFunction = d3.svg.line()
      .x((d) => d.x)
      .y((d) => d.y)
      .interpolate("basis");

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
    if (!this.worldData) return;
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
    let result = new Array();
    while (lat < 90) {
      const alt = SunCalc.getPosition(this.currDate, lat, lng).altitude;
      if (alt > peak) {
        peak = alt;
        result = new Array(peak, lat);
      }
      lat += this.PRECISION_LNG;
    }
    return result;
  }

  getSunLatLng() {
    let lng = -180;
    let peak = 0;
    let result = new Array(0, 0);
    while (lng < 180) {
      const alt = this.getAllSunPositionsAtLng(lng);
      if (alt.length > 0 && alt[0] > peak) {
        peak = alt[0];
        result = new Array(alt[1], lng);
      }
      lng += this.PRECISION_LAT;
    }
    return { lat: result[0], lng: result[1] };
  }

  getSunPosition() {
    const latLng = this.getSunLatLng();
    return this.coordToXY(new Array(latLng.lat, latLng.lng));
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

  coordToXY(coord) {
    const x = (coord[1] + 180) * this.SCALAR_X;
    const y = this.MAP_HEIGHT - (coord[0] + 90) * this.SCALAR_Y;
    return { x: x, y: y };
  }

  getTerminatorPoints() {
    const northSun = this.isNorthSun();
    const points = new Array();
    for (let lng = -180; lng <= 180; lng += this.PRECISION_LNG) {
      const lat = this.getSunriseSunsetLatitude(lng, northSun);
      points.push(this.coordToXY(new Array(lat, lng)));
    }
    if (northSun) {
      points.push({ x: this.MAP_WIDTH, y: this.MAP_HEIGHT });
      points.push({ x: 0, y: this.MAP_HEIGHT });
    } else {
      points.push({ x: this.MAP_WIDTH, y: 0 });
      points.push({ x: 0, y: 0 });
    }
    return points;
  }

  drawDefs(svgEl) {
    const defs = svgEl.append("defs");

    const bgGrad = defs.append("linearGradient")
      .attr("id", "bgGradient")
      .attr("x1", "0%")
      .attr("y1", "0%")
      .attr("x2", "100%")
      .attr("y2", "0%");

    bgGrad.append("stop")
      .attr("offset", "0%")
      .attr("stop-color", this.options.bgColorLeft);

    bgGrad.append("stop")
      .attr("offset", "100%")
      .attr("stop-color", this.options.bgColorRight);

    const sunGrad = defs.append("radialGradient")
      .attr("id", "sunGradient")
      .attr("cx", "50%")
      .attr("cy", "50%")
      .attr("r", "50%");

    sunGrad.append("stop")
      .attr("offset", "0%")
      .attr("stop-color", "#FFF2A6")
      .attr("stop-opacity", this.options.sunOpacity);

    sunGrad.append("stop")
      .attr("offset", "100%")
      .attr("stop-color", "#FFF2A6")
      .attr("stop-opacity", 0);
  }

  drawWorld(svgEl) {
    const projection = d3.geo.equirectangular()
      .scale(this.PROJECTION_SCALE)
      .translate(new Array(this.MAP_WIDTH / 2, this.MAP_HEIGHT / 2))
      .precision(0.1);

    const path = d3.geo.path().projection(projection);
