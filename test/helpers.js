"use strict";

const { JSDOM } = require("jsdom")

/**
 * Sets up the browser globals the library uses (a new DOM for every call).
 */
exports.setupDom = () => {
    const dom = new JSDOM(`<!DOCTYPE html><div id="calendar"></div>`, { url: "https://example.com/" })
    global.window = dom.window
    global.document = dom.window.document
    global.localStorage = dom.window.localStorage
    return dom
}

const pad = n => String(n).padStart(2, "0")
const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`

const tooltipText = count => {
    if (!count) { return "No contributions on some day." }
    return `${count.toLocaleString("en-US")} ${count === 1 ? "contribution" : "contributions"} on some day.`
}

/**
 * Builds a contributions page like the one served by GitHub
 * (https://github.com/users/<username>/contributions).
 *
 * @param {String} start The first day (YYYY-MM-DD).
 * @param {Number[]} counts The contribution counts, starting with the first day.
 */
exports.buildPage = (start, counts) => {
    const parts = start.split("-").map(Number)
    let cells = ""
    counts.forEach((count, i) => {
        const date = new Date(parts[0], parts[1] - 1, parts[2] + i)
        const id = `contribution-day-component-${i % 7}-${Math.floor(i / 7)}`
        cells += `<td tabindex="0" data-ix="${i}" style="width: 10px" data-date="${ymd(date)}" id="${id}" data-level="${count ? 1 : 0}" role="gridcell" class="ContributionCalendar-day"></td>
  <tool-tip for="${id}" popover="manual" class="sr-only position-absolute">${tooltipText(count)}</tool-tip>`
    })

    const legend = [0, 1, 2, 3, 4].map(level => `<div style="width: 10px; height: 10px" id="contribution-graph-legend-level-${level}" data-level="${level}" class="ContributionCalendar-day rounded-1 mr-1"><span class="sr-only">Contributions.</span></div>`).join("")

    return `<div class="js-yearly-contributions">
<div class="position-relative">
    <h2 class="f4 text-normal mb-2">42 contributions in the last year</h2>
    <a href="#year-link-2026" class="show-on-focus">Skip to contributions year list</a>
    <div class="py-2 graph-before-activity-overview">
      <div class="js-calendar-graph ContributionCalendar">
        <div style="max-width: 100%; overflow-y: hidden; overflow-x: auto">
          <table role="grid" class="ContributionCalendar-grid js-calendar-graph-table" style="border-spacing: 3px">
            <caption class="sr-only">Contribution Graph</caption>
            <thead><tr><td class="ContributionCalendar-label"><span class="sr-only">January</span><span aria-hidden="true">Jan</span></td></tr></thead>
            <tbody><tr>${cells}</tr></tbody>
          </table>
        </div>
        <div class="width-full f6 px-0 py-1">
          <div class="float-left"><a href="https://docs.github.com/">Learn how we count contributions</a></div>
          <div class="float-right color-fg-muted d-flex flex-items-center"><span>Less</span>${legend}<span>More</span></div>
        </div>
      </div>
    </div>
</div>
<div class="position-relative" id="user-activity-overview"><h3>Activity overview</h3></div>
</div>`
}

/**
 * Returns the texts of the stats columns.
 */
exports.stats = container => Array.from(container.querySelectorAll(".contrib-column")).map(col => {
    return Array.from(col.children).map(el => el.textContent.trim())
})
