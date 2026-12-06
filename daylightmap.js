class DaylightMap
    constructor: (svg, date, options = {}) ->
        unless SunCalc? and $? and d3?
            throw new Error "Unmet dependency (requires d3.js, jQuery, SunCalc)"
        unless svg
            throw new TypeError "DaylightMap must be instantiated with a valid SVG"

        @options =
            tickDur: options.tickDur || 400
            shadowOpacity: options.shadowOpacity || 0.7
            bgColorLeft: options.bgColorLeft || '#42448A'
            bgColorRight: options.bgColorRight || '#42448A'
            lightsColor: options.lightsColor || '#FFBEA0'
            lightsOpacity: options.lightsOpacity || 1
            sunOpacity: options.sunOpacity || .4
            # Unified label options for 12 & 6 marks (12 AM, 6 AM, 12 PM, 6 PM)
            labelColor12And6: options.labelColor12And6 || '#ffffff'
            labelFontSize12And6: options.labelFontSize12And6 || '20px'
            labelFont12And6: options.labelFont12And6 || 'sans-serif'
            labelBold12And6: options.labelBold12And6 ? false
            labelOffsetX12And6: options.labelOffsetX12And6 ? 6
            labelOffsetY12And6: options.labelOffsetY12And6 ? 15
            labelOpacity12And6: options.labelOpacity12And6 ? 1
            # Background box options for 12 & 6 labels
            labelBoxColor12And6: options.labelBoxColor12And6 || '#000000'
            labelBoxOpacity12And6: options.labelBoxOpacity12And6 ? 0.6
            labelBoxPaddingX12And6: options.labelBoxPaddingX12And6 ? 6
            labelBoxPaddingY12And6: options.labelBoxPaddingY12And6 ? 3
            labelBoxRadius12And6: options.labelBoxRadius12And6 ? 5
            # Unified label options for 3 & 9 marks (3 AM, 9 AM, 3 PM, 9 PM)
            labelColor3And9: options.labelColor3And9 || '#ffffff'
            labelFontSize3And9: options.labelFontSize3And9 || '10px'
            labelFont3And9: options.labelFont3And9 || 'sans-serif'
            labelBold3And9: options.labelBold3And9 ? false
            labelOffsetX3And9: options.labelOffsetX3And9 ? 5
            labelOffsetY3And9: options.labelOffsetY3And9 ? 8
            labelOpacity3And9: options.labelOpacity3And9 ? .7
            # Background box options for 3 & 9 labels
            labelBoxColor3And9: options.labelBoxColor3And9 || '#000000'
            labelBoxOpacity3And9: options.labelBoxOpacity3And9 ? 0.5
            labelBoxPaddingX3And9: options.labelBoxPaddingX3And9 ? 4
            labelBoxPaddingY3And9: options.labelBoxPaddingY3And9 ? 2
            labelBoxRadius3And9: options.labelBoxRadius3And9 ? 3

        @PRECISION_LAT = 1
        @PRECISION_LNG = 10

        # Use dynamic window dimensions to match any screen aspect ratio
        @MAP_WIDTH = window.innerWidth
        @MAP_HEIGHT = window.innerHeight
        @updateScalars()

        @WORLD_PATHS_URL = 'https://unpkg.com/world-atlas@1.1.4/world/50m.json'
        @CITIES_DATA_URL = 'https://s3-us-west-2.amazonaws.com/s.cdpn.io/215059/cities-200000.json'

        @svg = svg
        @isAnimating = false
        @cities = []
        @animInterval = null
        @currDate = date || new Date()
        @worldData = null
        @citiesData = null

        # Automatic resize listener to scale everything on the fly
        window.addEventListener 'resize', =>
            @MAP_WIDTH = window.innerWidth
            @MAP_HEIGHT = window.innerHeight
            @updateScalars()
            @redrawForResize()
            return

    updateScalars: ->
        @SCALAR_X = (@MAP_WIDTH / 360)
        @SCALAR_Y = (@MAP_HEIGHT / 180)
        @PROJECTION_SCALE = (@MAP_WIDTH / 6.25)

    redrawForResize: ->
        d3.select(@svg).selectAll("*").remove()
        @drawAll()

    colorLuminance: (hex, lum = 0) ->
        c = null
        i = 0
        rgb = '#'
        hex = String(hex).replace(/[^0-9a-f]/gi, '')
        if hex.length < 6
            hex = hex[0] + hex[0] + hex[1] + hex[1] + hex[2] + hex[2]
        while i < 3
            c = parseInt(hex.substr(i * 2, 2), 16)
            c = Math.round(Math.min(Math.max(0, c + c * lum), 255)).toString(16)
            rgb += ('00' + c).substr(c.length)
            i++
        return rgb

    isDaylight: (obj) ->
        return obj.altitude > 0

    isNorthSun: ->
        return @isDaylight(SunCalc.getPosition(@currDate, 90, 0))

    getSunriseSunsetLatitude: (lng, northSun) ->
        if northSun
            startLat = -90
            endLat = 90
            delta = @PRECISION_LAT
        else
            startLat = 90
            endLat = -90
            delta = -(@PRECISION_LAT)

        lat = startLat
        while lat isnt endLat
            if @isDaylight(SunCalc.getPosition(@currDate, lat, lng))
                return lat
            lat += delta
        return lat

    getAllSunPositionsAtLng: (lng) ->
        lat = -90
        peak = 0
        result = []
        while lat < 90
            alt = SunCalc.getPosition(@currDate, lat, lng).altitude
            if alt > peak
                peak = alt
                result = [peak, lat]
            lat += @PRECISION_LNG
        return result

    getSunLatLng: ->
        lng = -180
        peak = 0
        result = [0, 0]
        while lng < 180
            alt = @getAllSunPositionsAtLng(lng)
            if alt[0] > peak
                peak = alt[0]
                result = [alt[1], lng]
            lng += @PRECISION_LAT
        return { lat: result[0], lng: result[1] }

    getSunPosition: ->
        latLng = @getSunLatLng()
        return @coordToXY([latLng.lat, latLng.lng])

    wrapLongitude: (lng) ->
        wrapped = ((lng + 180) % 360 + 360) % 360 - 180
        return wrapped

    # Returns hour12 (1..12) and formatted label ("12 AM", "3 PM", etc.) relative to 12:00 solar noon
    getSolarHourInfo: (offsetHours) ->
        hour24 = (((12 + offsetHours) % 24) + 24) % 24
        period = if hour24 < 12 then 'AM' else 'PM'
        hour12 = hour24 % 12
        hour12 = 12 if hour12 is 0
        return
            hour12: hour12
            isMajor: (hour12 is 12 or hour12 is 6)
            label: "#{hour12} #{period}"

    getLabelGroupStyle: (isMajor) ->
        if isMajor
            color: @options.labelColor12And6
            fontSize: @options.labelFontSize12And6
            fontFamily: @options.labelFont12And6
            fontWeight: (if @options.labelBold12And6 then 'bold' else 'normal')
            offsetX: @options.labelOffsetX12And6
            offsetY: @options.labelOffsetY12And6
            opacity: @options.labelOpacity12And6
            boxColor: @options.labelBoxColor12And6
            boxOpacity: @options.labelBoxOpacity12And6
            boxPadX: @options.labelBoxPaddingX12And6
            boxPadY: @options.labelBoxPaddingY12And6
            boxRadius: @options.labelBoxRadius12And6
        else
            color: @options.labelColor3And9
            fontSize: @options.labelFontSize3And9
            fontFamily: @options.labelFont3And9
            fontWeight: (if @options.labelBold3And9 then 'bold' else 'normal')
            offsetX: @options.labelOffsetX3And9
            offsetY: @options.labelOffsetY3And9
            opacity: @options.labelOpacity3And9
            boxColor: @options.labelBoxColor3And9
            boxOpacity: @options.labelBoxOpacity3And9
            boxPadX: @options.labelBoxPaddingX3And9
            boxPadY: @options.labelBoxPaddingY3And9
            boxRadius: @options.labelBoxRadius3And9

    getLabelPosition: (mark) ->
        style = @getLabelGroupStyle(mark.isMajor)
        return ({ x: mark.x + style.offsetX, y: mark.midY + style.offsetY })

    getLabelBoxRect: (labelEl, pos, isMajor) ->
        style = @getLabelGroupStyle(isMajor)
        bbox = { width: 0, height: 0 }
        try
            node = if labelEl?.node? then labelEl.node() else labelEl
            if node?.getBBox?
                bbox = node.getBBox()
        fontPx = parseFloat(style.fontSize) || (if isMajor then 20 else 10)
        textWidth = if bbox.width > 0 then bbox.width else (fontPx * 2.8)
        textHeight = if bbox.height > 0 then bbox.height else (fontPx * 1.15)
        width = textWidth + style.boxPadX * 2
        height = textHeight + style.boxPadY * 2
        x = pos.x - style.boxPadX
        y = pos.y - (textHeight * 0.5) - style.boxPadY
        return { x: x, y: y, width: width, height: height }

    applyLabelBoxStyle: (boxSelection, isMajor) ->
        style = @getLabelGroupStyle(isMajor)
        boxSelection
            .attr('fill', style.boxColor)
            .attr('fill-opacity', style.boxOpacity)
            .attr('rx', style.boxRadius)
            .attr('ry', style.boxRadius)
            .attr('pointer-events', 'none')

    getAllSunriseSunsetCoords: (northSun) ->
        lng = -180
        coords = []
        while lng < 180
            coords.push([@getSunriseSunsetLatitude(lng, northSun), lng])
            lng += @PRECISION_LNG

        coords.push([@getSunriseSunsetLatitude(180, northSun), 180])
        return coords

    lineFunction: d3.svg.line().x((d) -> d.x).y((d) -> d.y).interpolate('basis')

    coordToXY: (coord) ->
        x = (coord[1] + 180) * @SCALAR_X
        y = @MAP_HEIGHT - (coord[0] + 90) * @SCALAR_Y
        return { x: x, y: y }

    getCityOpacity: (coord) ->
        if SunCalc.getPosition(@currDate, coord[0], coord[1]).altitude > 0
            return 0
        return 1

    getCityRadius: (population) ->
        if population < 100000
            return 0.2
        else if population < 500000
            return 0.4
        else if population < 1000000
            return 0.6
        else if population < 5000000
            return 0.8
        else if population < 10000000
            return 1
        else
            return 1.2

    getPath: (northSun) ->
        path = []
        coords = @getAllSunriseSunsetCoords(northSun)
        coords.forEach (val) =>
            path.push(@coordToXY(val))
        return path

    getPathString: (northSun) ->
        unless northSun then yStart = 0 else yStart = @MAP_HEIGHT
        pathStr = "M 0 #{yStart}"
        path = @getPath(northSun)
        pathStr += @lineFunction(path)

        pathStr += " L #{@MAP_WIDTH}, #{yStart} "
        pathStr += " L 0, #{yStart} "
        return pathStr

    createDefs: ->
        d3.select(@svg)
            .append('defs')
            .append('linearGradient')
            .attr('id', 'gradient')
            .attr('x1', '0%')
            .attr('y1', '0%')
            .attr('x2', '100%')
            .attr('y2', '0%')

        d3.select('#gradient')
            .append('stop')
            .attr('offset', '0%')
            .attr('stop-color', @options.bgColorLeft)

        d3.select('#gradient')
            .append('stop')
            .attr('offset', '100%')
            .attr('stop-color', @options.bgColorRight)

        d3.select(@svg)
            .select('defs')
            .append('linearGradient')
            .attr('id', 'landGradient')
            .attr('x1', '0%')
            .attr('y1', '0%')
            .attr('x2', '100%')
            .attr('y2', '0%')

        d3.select('#landGradient')
            .append('stop')
            .attr('offset', '0%')
            .attr('stop-color', @colorLuminance(@options.bgColorLeft, -0.5))

        d3.select('#landGradient')
            .append('stop')
            .attr('offset', '100%')
            .attr('stop-color', @colorLuminance(@options.bgColorRight, -0.5))

        d3.select(@svg)
            .select('defs')
            .append('radialGradient')
            .attr('id', 'radialGradient')

        # Smooth multi-stop falloff to eliminate the harsh outer ring edge
        stops = [
            { offset: '0%', opacity: @options.sunOpacity },
            { offset: '40%', opacity: @options.sunOpacity * 0.6 },
            { offset: '60%', opacity: @options.sunOpacity * 0.3 },
            { offset: '80%', opacity: @options.sunOpacity * 0.08 },
            { offset: '100%', opacity: 0 }
        ]

        stops.forEach (s) =>
            d3.select('#radialGradient')
                .append('stop')
                .attr('offset', s.offset)
                .attr('stop-opacity', s.opacity)
                .attr('stop-color', 'rgb(255, 255, 150)')

    drawSVG: ->
        d3.select(@svg)
            .attr('width', @MAP_WIDTH)
            .attr('height', @MAP_HEIGHT)
            .attr('viewBox', "0 0 #{@MAP_WIDTH} #{@MAP_HEIGHT}")
            .append('rect')
            .attr('width', @MAP_WIDTH)
            .attr('height', @MAP_HEIGHT)
            .attr('fill', "url(#gradient)")

    drawSun: ->
        xy = @getSunPosition()
        wrapX = if xy.x < 200 then xy.x + @MAP_WIDTH else (if xy.x > @MAP_WIDTH - 200 then xy.x - @MAP_WIDTH else -9999)
        wrapOpacity = if wrapX is -9999 then 0 else 1

        # Primary sun
        d3.select(@svg)
            .append('circle')
            .attr('cx', xy.x)
            .attr('cy', xy.y)
            .attr('id', 'sun')
            .attr('r', 200)
            .attr('opacity', 1)
            .attr('fill', 'url(#radialGradient)')

        # Wrapped clone sun for edge-crossing
        d3.select(@svg)
            .append('circle')
            .attr('cx', if wrapX is -9999 then xy.x else wrapX)
            .attr('cy', xy.y)
            .attr('id', 'sun-wrap')
            .attr('r', 200)
            .attr('opacity', wrapOpacity)
            .attr('fill', 'url(#radialGradient)')

    drawPath: ->
        path = @getPathString(@isNorthSun())
        d3.select(@svg)
            .append('path')
            .attr('id', 'nightPath')
            .attr('fill', "rgb(0,0,0)")
            .attr('fill-opacity', @options.shadowOpacity)
            .attr('d', path)

    drawEquator: ->
        startPoint = @coordToXY([0, -180])
        endPoint = @coordToXY([0, 180])

        d3.select(@svg)
            .append('line')
            .attr('id', 'equator')
            .attr('x1', startPoint.x)
            .attr('y1', startPoint.y)
            .attr('x2', endPoint.x)
            .attr('y2', endPoint.y)
            .attr('stroke', '#ffffff')
            .attr('stroke-opacity', 0.3)
            .attr('stroke-width', 1)

    drawParallels: ->
        parallels = [
            { lat: 23.5, id: 'tropic-cancer' },
            { lat: -23.5, id: 'tropic-capricorn' },
            { lat: 66.5, id: 'arctic-circle' },
            { lat: -66.5, id: 'antarctic-circle' }
        ]

        parallels.forEach (p) =>
            startPoint = @coordToXY([p.lat, -180])
            endPoint = @coordToXY([p.lat, 180])

            d3.select(@svg)
                .append('line')
                .attr('id', p.id)
                .attr('class', 'latitude-line')
                .attr('x1', startPoint.x)
                .attr('y1', startPoint.y)
                .attr('x2', endPoint.x)
                .attr('y2', endPoint.y)
                .attr('stroke', '#ffffff')
                .attr('stroke-opacity', 0.2)
                .attr('stroke-width', 1)
                .attr('stroke-dasharray', '2, 4')

    # 8 solar 3-hour marks (every 45° of longitude) anchored to the sun's current longitude
    getThreeHourMarks: ->
        sunLng = @getSunLatLng().lng
        marks = []
        midY = @MAP_HEIGHT / 2
        i = 0
        while i < 8
            offsetDeg = (i - 4) * 45
            offsetHours = offsetDeg / 15
            hourInfo = @getSolarHourInfo(offsetHours)
            lng = @wrapLongitude(sunLng + offsetDeg)
            topPoint = @coordToXY([90, lng])
            bottomPoint = @coordToXY([-90, lng])
            marks.push
                index: i
                offsetHours: offsetHours
                hour12: hourInfo.hour12
                isMajor: hourInfo.isMajor
                label: hourInfo.label
                lng: lng
                id: "hour-line-#{i}"
                boxId: "hour-label-box-#{i}"
                labelId: "hour-label-#{i}"
                x: topPoint.x
                y1: topPoint.y
                y2: bottomPoint.y
                midY: midY
            i++
        return marks

    applyLineStyle: (selection, isMajor) ->
        selection
            .attr('stroke', '#ff0000')
            .attr('stroke-opacity', 0.5)
            .attr('stroke-width', if isMajor then 2 else 2)
            .attr('stroke-dasharray', if isMajor then null else '2, 4')

    applyLabelStyle: (selection, isMajor) ->
        style = @getLabelGroupStyle(isMajor)
        selection
            .attr('fill', style.color)
            .attr('fill-opacity', style.opacity)
            .attr('font-size', style.fontSize)
            .attr('font-family', style.fontFamily)
            .attr('font-weight', style.fontWeight)
            .attr('pointer-events', 'none')

    drawThreeHourLines: ->
        marks = @getThreeHourMarks()

        marks.forEach (m) =>
            lineEl = d3.select(@svg)
                .append('line')
                .attr('id', m.id)
                .attr('class', 'three-hour-line')
                .attr('data-solar-offset', m.offsetHours)
                .attr('x1', m.x)
                .attr('y1', m.y1)
                .attr('x2', m.x)
                .attr('y2', m.y2)

            @applyLineStyle(lineEl, m.isMajor)

            pos = @getLabelPosition(m)
            boxEl = d3.select(@svg)
                .append('rect')
                .attr('id', m.boxId)
                .attr('class', 'three-hour-label-box')
            @applyLabelBoxStyle(boxEl, m.isMajor)

            labelEl = d3.select(@svg)
                .append('text')
                .attr('id', m.labelId)
                .attr('class', 'three-hour-label')
                .attr('x', pos.x)
                .attr('y', pos.y)
                .attr('dy', '0.35em')
                .text(m.label)

            @applyLabelStyle(labelEl, m.isMajor)

            rect = @getLabelBoxRect(labelEl, pos, m.isMajor)
            boxEl
                .attr('x', rect.x)
                .attr('y', rect.y)
                .attr('width', rect.width)
                .attr('height', rect.height)

        @shuffleElements()

    redrawThreeHourLines: (animate = false) ->
        lines = d3.select(@svg).selectAll('.three-hour-line')
        labels = d3.select(@svg).selectAll('.three-hour-label')
        if lines.empty() or lines[0].length isnt 8 or labels.empty() or labels[0].length isnt 8
            d3.select(@svg).selectAll('.three-hour-line, .three-hour-label-box, .three-hour-label').remove()
            @drawThreeHourLines()
            return

        marks = @getThreeHourMarks()
        marks.forEach (m) =>
            el = d3.select("##{m.id}")
            labelEl = d3.select("##{m.labelId}")
            if el.empty() or labelEl.empty()
                d3.select(@svg).selectAll('.three-hour-line, .three-hour-label-box, .three-hour-label').remove()
                @drawThreeHourLines()
                return

            @applyLineStyle(el, m.isMajor)
            @applyLabelStyle(labelEl, m.isMajor)

            curX = parseFloat(el.attr('x1'))
            wrappedJump = Math.abs(m.x - curX) > (@MAP_WIDTH * 0.5)

            pos = @getLabelPosition(m)
            labelEl.text(m.label)

            boxEl = d3.select("##{m.boxId}")
            if boxEl.empty()
                boxEl = d3.select(@svg)
                    .append('rect')
                    .attr('id', m.boxId)
                    .attr('class', 'three-hour-label-box')
            @applyLabelBoxStyle(boxEl, m.isMajor)
            rect = @getLabelBoxRect(labelEl, pos, m.isMajor)

            if animate and not wrappedJump
                el.transition()
                    .duration(@options.tickDur)
                    .ease('linear')
                    .attr('x1', m.x)
                    .attr('y1', m.y1)
                    .attr('x2', m.x)
                    .attr('y2', m.y2)

                labelEl.transition()
                    .duration(@options.tickDur)
                    .ease('linear')
                    .attr('x', pos.x)
                    .attr('y', pos.y)

                boxEl.transition()
                    .duration(@options.tickDur)
                    .ease('linear')
                    .attr('x', rect.x)
                    .attr('y', rect.y)
                    .attr('width', rect.width)
                    .attr('height', rect.height)
            else
                el.interrupt()
                    .attr('x1', m.x)
                    .attr('y1', m.y1)
                    .attr('x2', m.x)
                    .attr('y2', m.y2)

                labelEl.interrupt()
                    .attr('x', pos.x)
                    .attr('y', pos.y)

                boxEl.interrupt()
                    .attr('x', rect.x)
                    .attr('y', rect.y)
                    .attr('width', rect.width)
                    .attr('height', rect.height)

        @shuffleElements()

    drawLand: ->
        renderLand = (data) =>
            baseHeight = @MAP_WIDTH / 2
            projection = d3.geo.equirectangular()
                .scale(@PROJECTION_SCALE)
                .translate([@MAP_WIDTH / 2, baseHeight / 2])
                .precision(0.1)

            worldPath = d3.geo.path().projection(projection)

            scaleY = @MAP_HEIGHT / baseHeight

            d3.select(@svg)
                .append('g')
                .attr('id', 'land-group')
                .attr('transform', "scale(1, #{scaleY})")
                .append('path')
                .attr('id', 'land')
                .attr('fill', 'url(#landGradient)')
                .datum(topojson.feature(data, data.objects.land))
                .attr('d', worldPath)

            @shuffleElements()

        if @worldData
            renderLand(@worldData)
        else
            $.get @WORLD_PATHS_URL, (data) =>
                @worldData = data
                renderLand(data)

    drawCities: ->
        renderCities = (data) =>
            @cities = []
            data.forEach (val, i) =>
                coords = [parseFloat(val[2]), parseFloat(val[3])]
                xy = @coordToXY(coords)
                id = "city#{i}"
                opacity = @getCityOpacity(coords)
                radius = @getCityRadius(val[0])

                d3.select(@svg)
                    .append('circle')
                    .attr('cx', xy.x)
                    .attr('cy', xy.y)
                    .attr('id', id)
                    .attr('r', radius)
                    .attr('opacity', opacity * @options.lightsOpacity)
                    .attr('fill', @options.lightsColor)

                @cities.push
                    title: val[1]
                    country: val[5]
                    latlng: coords
                    xy: xy
                    population: parseInt(val[0])
                    id: id
                    opacity: opacity

            @shuffleElements()

        if @citiesData
            renderCities(@citiesData)
        else
            $.get @CITIES_DATA_URL, (data) =>
                @citiesData = data
                renderCities(data)

    searchCities: (str) ->
        cities = _.filter(@cities, (val) -> (val.title.toLowerCase().indexOf(str) is 0))
        cities = _.sortBy(cities, (val) -> val.population)
        cities.reverse()

    redrawSun: (animate) ->
        xy = @getSunPosition()
        curX = parseInt(d3.select("#sun").attr('cx')) || xy.x

        wrapX = if xy.x < 200 then xy.x + @MAP_WIDTH else (if xy.x > @MAP_WIDTH - 200 then xy.x - @MAP_WIDTH else -9999)
        wrapOpacity = if wrapX is -9999 then 0 else 1

        # Animate or jump primary sun
        if animate and ((Math.abs(xy.x - curX)) < (@MAP_WIDTH * 0.8))
            d3.select("#sun")
                .transition()
                .duration(@options.tickDur)
                .ease('linear')
                .attr('cx', xy.x)
                .attr('cy', xy.y)
        else
            d3.select("#sun")
                .attr('cx', xy.x)
                .attr('cy', xy.y)

        # Animate or update wrapped sun clone
        wrapEl = d3.select("#sun-wrap")
        curWrapX = parseInt(wrapEl.attr('cx')) || (if wrapX is -9999 then xy.x else wrapX)

        if animate and wrapX isnt -9999 and ((Math.abs(wrapX - curWrapX)) < (@MAP_WIDTH * 0.8))
            wrapEl.transition()
                .duration(@options.tickDur)
                .ease('linear')
                .attr('cx', wrapX)
                .attr('cy', xy.y)
                .attr('opacity', wrapOpacity)
        else
            wrapEl.attr('cx', if wrapX is -9999 then xy.x else wrapX)
                .attr('cy', xy.y)
                .attr('opacity', wrapOpacity)

    redrawCities: ->
        @cities.forEach (val, i) =>
            opacity = @getCityOpacity(val.latlng)
            if val.opacity isnt opacity
                @cities[i].opacity = opacity
                d3.select("##{val.id}")
                    .transition()
                    .duration(@options.tickDur * 2)
                    .attr('opacity', @options.lightsOpacity * opacity)

    redrawPath: (animate) ->
        path = @getPathString(@isNorthSun(@currDate))
        nightPath = d3.select('#nightPath')
        if animate
            nightPath.transition()
                .duration(@options.tickDur)
                .ease('linear')
                .attr('d', path)
        else
            nightPath.attr('d', path)

    redrawAll: (increment = 15, animate = true) ->
        @currDate.setMinutes(@currDate.getMinutes() + increment)
        @redrawPath(animate)
        @redrawSun(animate)
        @redrawCities()
        @redrawThreeHourLines(animate)

    drawAll: ->
        @drawSVG()
        @createDefs()
        @drawLand()
        @drawEquator()
        @drawParallels()
        @drawThreeHourLines()
        @drawPath()
        @drawSun()
        @drawCities()

    shuffleElements: ->
        $('#land-group').insertBefore('#nightPath')
        $('#equator').insertBefore('#nightPath')
        $('.latitude-line').insertBefore('#nightPath')
        $('#sun').insertBefore('#land-group')
        $('#sun-wrap').insertBefore('#land-group')
        $('.three-hour-line').appendTo(@svg)
        $('.three-hour-label-box').appendTo(@svg)
        $('.three-hour-label').appendTo(@svg)

    animate: (increment = 0) ->
        unless @isAnimating
            @isAnimating = true
            @animInterval = setInterval =>
                @redrawAll(increment)
                $(document).trigger('update-date-time', @currDate)
            , @options.tickDur

    stop: ->
        @isAnimating = false
        clearInterval @animInterval

    init: ->
        @drawAll()

        # Keep time perfectly synced to the actual system clock
        setInterval =>
            return if @isAnimating

            # Sync directly with real system time instead of mutating blindly
            @currDate = new Date()

            # Redraw without animation to snap to the current minute
            @redrawPath(false)
            @redrawSun(false)
            @redrawCities()
            @redrawThreeHourLines(false)

            $(document).trigger('update-date-time', @currDate)
        , 10000 # Check every 10 seconds (or 1000ms for exact minute changes)

updateDateTime = (date) ->
    $('.curr-time').find('span').html(moment(date).format("HH:mm"))
    $('.curr-date').find('span').text(moment(date).format("DD MMM"))


$(document).ready ->
    svg = document.getElementById('daylight-map')
    map = new DaylightMap(svg, new Date())
    map.init()

    updateDateTime(map.currDate)

    $(document).on 'update-date-time', (date) ->
        updateDateTime(map.currDate)

    $('.toggle-btn').on 'click', (e) ->
        e.preventDefault()
        $el = $(this)
        $el.toggleClass 'active'

    $('.js-skip').on 'click', (e) ->
        e.preventDefault()
        $el = $(this)
        animate = false
        map.stop()
        $('.js-animate').removeClass 'animating'

        if $el.attr('data-animate') then animate = true
        map.redrawAll(parseInt($(this).attr('data-skip')), animate)
        updateDateTime(map.currDate)

    $('.js-animate').on 'click', (e) ->
        $el = $(this)
        e.preventDefault()
        if $el.hasClass 'animating'
            $el.removeClass 'animating'
            map.stop()
        else
            $el.addClass 'animating'
            map.animate(10)
