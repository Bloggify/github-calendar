"use strict";

// Dates must not be shifted in the time zones behind UTC (#138)
process.env.TZ = "America/Los_Angeles"

const test = require("node:test")
    , assert = require("node:assert")
    , { setupDom, buildPage, stats } = require("./helpers")
    , GitHubCalendar = require("..")

const render = (options, page) => {
    setupDom()
    const container = document.getElementById("calendar")
    const calls = []
    const proxy = (username, range) => {
        calls.push([username, range])
        return Promise.resolve(typeof page === "function" ? page(calls.length) : page)
    }
    return GitHubCalendar(container, "octo-user", Object.assign({ proxy, cache: 0 }, options)).then(() => ({ container, calls }))
}

// Jan 1 - Jan 10, 2023
const COUNTS = [1, 2, 0, 3, 1234, 5, 0, 0, 1, 1]
const PAGE = buildPage("2023-01-01", COUNTS)

test("exports the function as default and named export", () => {
    assert.strictEqual(typeof GitHubCalendar, "function")
    assert.strictEqual(GitHubCalendar.GitHubCalendar, GitHubCalendar)
})

test("computes the total and the streaks", async () => {
    const { container } = await render({}, PAGE)
    assert.deepStrictEqual(stats(container), [
        ["Contributions in the last year", "1247 total", "Jan 1, 2023 – Jan 10, 2023"]
      , ["Longest streak", "3 days", "January 4 – January 6"]
      , ["Current streak", "2 days", "January 9 – January 10"]
    ])
})

test("keeps the current streak when there are no contributions today yet", async () => {
    const { container } = await render({}, buildPage("2023-01-01", [0, 1, 1, 0]))
    assert.deepStrictEqual(stats(container)[2], ["Current streak", "2 days", "January 2 – January 3"])
})

test("resets the current streak after a full day without contributions", async () => {
    const { container } = await render({}, buildPage("2023-01-01", [1, 1, 0, 0]))
    assert.deepStrictEqual(stats(container)[2], ["Current streak", "0 days", "Last contributed on January 2."])
})

test("does not compute the stats when global_stats is false", async () => {
    const { container } = await render({ global_stats: false }, PAGE)
    assert.strictEqual(stats(container).length, 0)
})

test("removes the hidden and unrelated elements", async () => {
    const { container } = await render({}, PAGE)
    assert.strictEqual(container.querySelectorAll("h2, .sr-only, .show-on-focus, tool-tip, #user-activity-overview").length, 0)
    assert.strictEqual(container.querySelectorAll(".js-calendar-graph-table .ContributionCalendar-day").length, COUNTS.length)
})

test("shows the summary text, with the username escaped", async () => {
    let { container } = await render({}, PAGE)
    let summary = container.querySelector(".width-full > .float-left")
    assert.match(summary.textContent, /commits made by @octo-user/)
    assert.strictEqual(summary.querySelector("a").getAttribute("href"), "https://github.com/octo-user")

    setupDom()
    container = document.getElementById("calendar")
    await GitHubCalendar(container, "<b>x</b>", { proxy: () => Promise.resolve(PAGE), cache: 0 })
    summary = container.querySelector(".width-full > .float-left")
    assert.strictEqual(summary.querySelector("b"), null)
    assert.match(summary.textContent, /@<b>x<\/b>/)

    container = (await render({ summary_text: "" }, PAGE)).container
    assert.strictEqual(container.querySelector(".width-full > .float-left").innerHTML, "")
})

test("shows the tooltips", async () => {
    const { container } = await render({ tooltips: true }, PAGE)
    const day = container.querySelector('[data-date="2023-01-05"]')
    assert.strictEqual(day.getAttribute("data-count"), "1234")
    day.dispatchEvent(new window.MouseEvent("mouseenter"))
    const tooltip = container.querySelector(".day-tooltip")
    assert.strictEqual(tooltip.innerHTML, "<strong>1234 contributions</strong> on Jan 5, 2023")
    assert.ok(tooltip.classList.contains("is-visible"))
    day.dispatchEvent(new window.MouseEvent("mouseleave"))
    assert.ok(!tooltip.classList.contains("is-visible"))
})

test("sets the custom colors", async () => {
    const { container } = await render({ colors: ["#000", "#111", "#222", "#333", "#444"] }, PAGE)
    assert.strictEqual(container.style.getPropertyValue("--color-calendar-graph-day-bg"), "#000")
    assert.strictEqual(container.style.getPropertyValue("--color-calendar-graph-day-L4-bg"), "#444")
})

test("displays a specific year", async () => {
    const { container, calls } = await render({ year: 2023 }, PAGE)
    assert.deepStrictEqual(calls, [["octo-user", { from: "2023-01-01", to: "2023-12-31" }]])
    const columns = stats(container)
    assert.strictEqual(columns[0][0], "Contributions in 2023")
    // No current streak for the past years
    assert.strictEqual(columns.length, 2)
})

test("wraps the table when responsive is enabled", async () => {
    const { container } = await render({ responsive: true }, PAGE)
    assert.ok(container.querySelector(".calendar-responsive-wrapper > table.js-calendar-graph-table"))
})

test("caches the calendar, but not the error responses", async () => {
    setupDom()
    let calls = 0
    const proxy = () => {
        calls++
        return Promise.resolve(calls === 1 ? "<p>Not Found</p>" : PAGE)
    }
    const errors = []
    const origError = console.error
    console.error = e => errors.push(e)
    try {
        const container = document.getElementById("calendar")
        await GitHubCalendar(container, "octo-user", { proxy })
        assert.strictEqual(errors.length, 1)
        assert.strictEqual(localStorage.getItem("gh_calendar_content.octo-user"), null)

        await GitHubCalendar(container, "octo-user", { proxy })
        await GitHubCalendar(container, "octo-user", { proxy })
        assert.strictEqual(calls, 2)
        assert.strictEqual(localStorage.getItem("gh_calendar_content.octo-user"), PAGE)
        assert.strictEqual(stats(container).length, 3)
    } finally {
        console.error = origError
    }
})

test("retries when GitHub has not rendered the calendar yet", async () => {
    const loading = `<div class="js-yearly-contributions"><include-fragment src="/x"></include-fragment></div>`
    const { container, calls } = await render({}, n => n === 1 ? loading : PAGE)
    assert.strictEqual(calls.length, 2)
    assert.strictEqual(stats(container).length, 3)
})

test("does not cache when cache is 0", async () => {
    await render({ cache: 0 }, PAGE)
    assert.strictEqual(localStorage.getItem("gh_calendar_content.octo-user"), null)
})

test("can reuse the same options object for different users", async () => {
    setupDom()
    const pages = {
        first: buildPage("2023-01-01", [1, 1])
      , second: buildPage("2023-01-01", [5, 0, 0])
    }
    const options = { proxy: username => Promise.resolve(pages[username]) }
    const a = document.createElement("div")
        , b = document.createElement("div")
    await GitHubCalendar(a, "first", options)
    await GitHubCalendar(b, "second", options)
    assert.strictEqual(stats(a)[0][1], "2 total")
    assert.strictEqual(stats(b)[0][1], "5 total")
    assert.deepStrictEqual(Object.keys(options), ["proxy"])
})

test("works when GitHub's heading is missing", async () => {
    const { container } = await render({}, PAGE.replace(/<h2[^]*?<\/h2>/, ""))
    assert.strictEqual(stats(container)[0][1], "1247 total")
})

test("throws on invalid arguments", () => {
    setupDom()
    assert.throws(() => GitHubCalendar(".missing", "octo-user"), /Cannot find the calendar container/)
    assert.throws(() => GitHubCalendar("#calendar", "octo-user", { year: "abc" }), /Invalid year/)
})
