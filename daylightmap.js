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

    this.WORLD_PATHS_URL = "https://jsdelivr.net";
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
