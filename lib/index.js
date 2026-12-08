"use strict";

const $ = require("elly")
    , formatoid = require("formatoid")

const DATE_FORMAT1 = "MMM D, YYYY"
    , DATE_FORMAT2 = "MMMM D"

const MONTH_NAMES = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

const LEVEL_COLOR_VARIABLES = [
    "--color-calendar-graph-day-bg"
  , "--color-calendar-graph-day-L1-bg"
  , "--color-calendar-graph-day-L2-bg"
  , "--color-calendar-graph-day-L3-bg"
  , "--color-calendar-graph-day-L4-bg"
]

const DAY_SELECTOR = ".ContributionCalendar-day[data-date]"

// How many times to retry when GitHub has not rendered the calendar yet
const MAX_RETRIES = 10
    , RETRY_DELAY = 500

function printDayCount(dayCount) {
    return  `${dayCount} ${(dayCount === 1) ? "day" : "days"}`
}

function escapeHtml(str) {
    return String(str).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`)
}

/*!
 * parseDate
 * Parses a `YYYY-MM-DD` string as a local date (`new Date("YYYY-MM-DD")`
 * would be UTC midnight, which is the previous day in negative UTC offsets).
 */
function parseDate(str) {
    const parts = String(str).split("-").map(Number)
    return new Date(parts[0], parts[1] - 1, parts[2])
}

/*!
 * parseDays
 * Reads the days from the calendar table. The contribution counts are only
 * available in the `<tool-tip>` texts, so they are also stored in the
 * `data-count` attribute of each day (used by the tooltips).
 */
function parseDays(cal) {
    const tips = {}
    cal.querySelectorAll("tool-tip[for]").forEach(tip => {
        tips[tip.getAttribute("for")] = tip.textContent
    })

    return Array.from(cal.querySelectorAll(DAY_SELECTOR)).map(day => {
        const tip = tips[day.id] || ""
        const m = tip.match(/(No|[0-9,]+) contributions?/i)
        const count = m && m[1].toLowerCase() !== "no" ? Number(m[1].replace(/,/g, "")) : 0
        day.setAttribute("data-count", count)
        return { date: parseDate(day.getAttribute("data-date")), count }
    }).sort((a, b) => a.date - b.date)
}

/*!
 * computeStats
 * Computes the total, the longest and the current streaks from the days
 * (sorted by date). The last day is usually today: if there are no
 * contributions yet, the streak ending yesterday is still the current one.
 */
function computeStats(days) {
    const stats = {
        last_year: 0
      , range: days.length ? [days[0].date, days[days.length - 1].date] : []
      , longest_streak: 0
      , longest_streak_range: []
      , current_streak: 0
      , current_streak_range: []
      , last_contributed: null
    }

    let streak = 0
      , streakStart = null
    days.forEach((d, i) => {
        stats.last_year += d.count
        if (d.count > 0) {
            if (streak === 0) {
                streakStart = d.date
            }
            streak++
            stats.last_contributed = d.date
            if (streak > stats.longest_streak) {
                stats.longest_streak = streak
                stats.longest_streak_range = [streakStart, d.date]
            }
        } else if (i < days.length - 1) {
            streak = 0
        }
    })

    if (streak) {
        stats.current_streak = streak
        stats.current_streak_range = [streakStart, stats.last_contributed]
    }

    return stats
}

/*!
 * makeResponsive
 * Scales the calendar table to the width of its parent.
 */
function makeResponsive(container) {
    const table = container.querySelector("table.js-calendar-graph-table")
    if (!table) { return }

    const wrapper = document.createElement("div")
    wrapper.className = "calendar-responsive-wrapper"
    wrapper.style.overflow = "hidden"
    table.parentNode.insertBefore(wrapper, table)
    wrapper.appendChild(table)

    table.style.margin = "0"
    table.style.transformOrigin = "0 0"

    const resize = () => {
        const width = table.offsetWidth
        if (!width || !wrapper.clientWidth) { return }
        const scale = wrapper.clientWidth / width
        table.style.transform = `scale(${scale})`
        wrapper.style.height = `${table.offsetHeight * scale}px`
    }

    resize()
    if (typeof ResizeObserver === "function") {
        new ResizeObserver(resize).observe(container)
    } else {
        window.addEventListener("resize", resize)
    }
}

function addTooltips(container) {
    const tooltip = document.createElement("div")
    tooltip.classList.add("day-tooltip")
    container.appendChild(tooltip)

    // Add mouse event listener to show & hide tooltip
    const days = container.querySelectorAll(`.js-calendar-graph-table ${DAY_SELECTOR}`)
    days.forEach(day => {
        day.addEventListener("mouseenter", (e) => {
            let contribCount = e.target.getAttribute("data-count")
            if (contribCount === "0") {
                contribCount = "No contributions"
            } else if (contribCount === "1") {
                contribCount = "1 contribution"
            } else {
                contribCount = `${contribCount} contributions`
            }
            const date = parseDate(e.target.getAttribute("data-date"))
            const dateText = `${MONTH_NAMES[date.getMonth()]} ${date.getDate()}, ${date.getFullYear()}`
            tooltip.innerHTML = `<strong>${contribCount}</strong> on ${dateText}`
            tooltip.classList.add("is-visible")
            // The tooltip is positioned relative to its offset parent (a
            // positioned ancestor of the container), or to the page
            const parent = tooltip.offsetParent
                , isPage = !parent || parent === document.body || parent === document.documentElement
                , base = isPage ? null : parent.getBoundingClientRect()
                , offsetX = isPage ? window.pageXOffset : parent.scrollLeft - base.left - parent.clientLeft
                , offsetY = isPage ? window.pageYOffset : parent.scrollTop - base.top - parent.clientTop
                , size = e.target.getBoundingClientRect()
                , leftPos = size.left + offsetX - tooltip.offsetWidth / 2 + size.width / 2
                , topPos = size.bottom + offsetY - tooltip.offsetHeight - 2 * size.height
            tooltip.style.top = `${topPos}px`
            tooltip.style.left = `${leftPos}px`
        })
        day.addEventListener("mouseleave", () => {
            tooltip.classList.remove("is-visible")
        })
    })
}

/**
 * GitHubCalendar
 * Brings the contributions calendar from GitHub (provided username) into your page.
 *
 * @name GitHubCalendar
 * @function
 * @param {String|HTMLElement} container The calendar container (query selector or the element itself).
 * @param {String} username The GitHub username.
 * @param {Object} options An object containing the following fields:
 *
 *    - `summary_text` (String): The text (HTML) that appears under the calendar (defaults to: `"Summary of
 *      pull requests, issues opened, and commits made by <username>"`). Set it to an empty string to hide it.
 *    - `proxy` (Function): A function that receives as arguments the username (string) and the date range (`{ from, to }`, only when `year` is set) and should return a promise resolving the HTML content of the contributions page.
 *      The default is using @Bloggify's APIs.
 *    - `global_stats` (Boolean): If `false`, the global stats (total, longest and current streaks) will not be calculated and displayed. By default this is enabled.
 *      Since GitHub only provides the data for the last year, the streaks cannot be longer than the calendar.
 *    - `responsive` (Boolean): If `true`, the graph is scaled to fill the width of the container. By default this is disabled.
 *    - `tooltips` (Boolean): If `true`, tooltips will be shown when hovered over calendar days. By default this is disabled.
 *    - `cache` (Number) The cache time in seconds (default: one day). Set it to `0` to disable the cache.
 *    - `colors` (Array): Custom colors for the contribution levels, from no contributions to the most contributions
 *      (e.g. `["#ebedf0", "#ffee4a", "#ffc501", "#fe9600", "#03001c"]`). They are set as CSS variables on the container,
 *      so they require the bundled CSS (or CSS using the same `--color-calendar-graph-day-*` variables).
 *    - `year` (Number): If provided, the calendar of this year is displayed instead of the last year.
 *      The year is passed to the `proxy` function (as the second argument) and the proxy has to support it.
 *
 * @return {Promise} A promise resolved when the calendar is rendered (errors are logged in the console).
 */
function GitHubCalendar (container, username, options) {

    const element = $(container)
    if (!element) {
        throw new Error(`Cannot find the calendar container: ${container}`)
    }
    container = element

    // Copy the options, so the same object can be reused for other calendars
    options = Object.assign({}, options)

    if (options.year !== undefined && !Number.isInteger(Number(options.year))) {
        throw new Error(`Invalid year: ${options.year}`)
    }

    if (Array.isArray(options.colors)) {
        options.colors.slice(0, LEVEL_COLOR_VARIABLES.length).forEach((color, i) => {
            container.style.setProperty(LEVEL_COLOR_VARIABLES[i], color)
        })
    }

    if (options.summary_text === undefined) {
        const user = escapeHtml(username)
        options.summary_text = `Summary of pull requests, issues opened, and commits made by <a href="https://github.com/${encodeURIComponent(username)}" target="_blank" rel="noopener">@${user}</a>`
    }
    // `cache: 0` (or `false`) disables the cache
    options.cache = (options.cache === undefined ? 24 * 60 * 60 : Number(options.cache) || 0) * 1000

    const year = options.year ? Number(options.year) : null
        , range = year ? {
            from: `${year}-01-01`
          , to: `${year}-12-31`
        } : null
        , isPastYear = year !== null && year < new Date().getFullYear()

    if (options.global_stats === false) {
        container.style.minHeight = "175px"
    }

    const cacheSuffix = year ? `${username}.${year}` : username
    const cacheKeys = {
        content: `gh_calendar_content.${cacheSuffix}`,
        expire_at: `gh_calendar_expire.${cacheSuffix}`
    }

    // We need a proxy for CORS
    options.proxy = options.proxy || ((username, range) => {
        let url = `https://api.bloggify.net/gh-calendar/?username=${encodeURIComponent(username)}`
        if (range) {
            url += `&from=${range.from}&to=${range.to}`
        }
        return fetch(url).then(r => r.text())
    })

    // localStorage may be unavailable (e.g. disabled or full storage)
    const storage = {
        get (key) {
            try { return localStorage.getItem(key) } catch (e) { return null }
        },
        set (key, value) {
            try { localStorage.setItem(key, value) } catch (e) {}
        }
    }

    options.getCalendar = options.getCalendar || (username => {
        if (options.cache && Date.now() < +storage.get(cacheKeys.expire_at)) {
            const content = storage.get(cacheKeys.content)
            if (content) {
                return Promise.resolve(content)
            }
        }

        return options.proxy(username, range).then(body => {
            // Do not cache error responses or the pages which are still loading
            if (options.cache && /js-yearly-contributions/.test(body) && !/<include-fragment/.test(body)) {
                storage.set(cacheKeys.content, body)
                storage.set(cacheKeys.expire_at, Date.now() + options.cache)
            }
            return body
        })
    })

    const render = cal => {
        // Remove the heading (GitHub's total), the activity overview and the 3D visualiser link
        cal.querySelectorAll(".position-relative h2, #user-activity-overview").forEach(el => el.remove())
        for (const a of cal.querySelectorAll("a")) {
            if (a.textContent.includes("View your contributions in 3D, VR and IRL!")) {
                a.parentElement.remove()
            }
        }

        // Read the contribution counts (from the tooltip texts) before
        // removing the elements which are hidden by GitHub's CSS (the
        // tooltips, the "Contribution Graph" caption, the "Skip to
        // contributions year list" link etc.)
        const days = parseDays(cal)
        cal.querySelectorAll(".sr-only, .show-on-focus, tool-tip").forEach(el => el.remove())

        // Replace the "Learn how we count contributions" link with the summary text
        const summary = cal.querySelector(".width-full > .float-left")
        if (summary) {
            summary.innerHTML = options.summary_text
        }

        if (options.global_stats !== false) {
            const parsed = computeStats(days)

            const lastContributed = parsed.last_contributed
                ? `Last contributed on ${formatoid(parsed.last_contributed, DATE_FORMAT2)}.`
                : "Rock - Hard Place"

            let currentStreakInfo = parsed.current_streak
                ? `${formatoid(parsed.current_streak_range[0], DATE_FORMAT2)} &ndash; ${formatoid(parsed.current_streak_range[1], DATE_FORMAT2)}`
                : lastContributed

            let longestStreakInfo = parsed.longest_streak
                ? `${formatoid(parsed.longest_streak_range[0], DATE_FORMAT2)} &ndash; ${formatoid(parsed.longest_streak_range[1], DATE_FORMAT2)}`
                : lastContributed

            const totalTitle = year ? `Contributions in ${year}` : "Contributions in the last year"
                , totalRange = parsed.range.length
                ? `${formatoid(parsed.range[0], DATE_FORMAT1)} &ndash; ${formatoid(parsed.range[1], DATE_FORMAT1)}`
                : ""

            let firstCol = $("<div>", {
                "class": "contrib-column contrib-column-first table-column"
                , html: `<span class="text-muted">${totalTitle}</span>
                        <span class="contrib-number">${parsed.last_year} total</span>
                        <span class="text-muted">${totalRange}</span>`
            })

            let secondCol = $("<div>", {
                    "class": "contrib-column table-column"
                  , html: `<span class="text-muted">Longest streak</span>
                           <span class="contrib-number">${printDayCount(parsed.longest_streak)}</span>
                           <span class="text-muted">${longestStreakInfo}</span>`
            })

            cal.appendChild(firstCol)
            cal.appendChild(secondCol)

            // A current streak makes no sense for the past years
            if (!isPastYear) {
                cal.appendChild($("<div>", {
                        "class": "contrib-column table-column"
                      , html: `<span class="text-muted">Current streak</span>
                               <span class="contrib-number">${printDayCount(parsed.current_streak)}</span>
                               <span class="text-muted">${currentStreakInfo}</span>`
                }))
            }
        }

        container.innerHTML = cal.innerHTML

        if (options.responsive === true) {
            makeResponsive(container)
        }

        if (options.tooltips === true) {
            addTooltips(container)
        }
    }

    const fetchCalendar = attempt => options.getCalendar(username).then(body => {
        let div = document.createElement("div")
        div.innerHTML = body

        // GitHub may answer with a loading placeholder: try again later
        if (div.querySelector("include-fragment")) {
            if (attempt >= MAX_RETRIES) {
                throw new Error(`The contributions calendar of ${username} is still loading after ${MAX_RETRIES} retries.`)
            }
            return new Promise(resolve => setTimeout(resolve, RETRY_DELAY)).then(() => fetchCalendar(attempt + 1))
        }

        let cal = div.querySelector(".js-yearly-contributions")
        if (!cal) {
            throw new Error(`Cannot find the contributions calendar of ${username} in the response.`)
        }

        render(cal)
    })

    return fetchCalendar(0).catch(e => console.error(e))
}

module.exports = GitHubCalendar

// Support `import { GitHubCalendar } from "github-calendar"` too
module.exports.GitHubCalendar = GitHubCalendar
