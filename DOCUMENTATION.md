## Documentation

You can see below the API reference of this module.

### `GitHubCalendar(container, username, options)` <sup><small><kbd>function</kbd></small></sup>

Brings the contributions calendar from GitHub (provided username) into your page.

#### Params
- **String|HTMLElement** `container`: The calendar container (query selector or the element itself).
- **String** `username`: The GitHub username.
- **Object** `options`: An object containing the following fields:

   - `summary_text` (String): The text (HTML) that appears under the calendar (defaults to: `"Summary of
     pull requests, issues opened, and commits made by <username>"`). Set it to an empty string to hide it.
   - `proxy` (Function): A function that receives as arguments the username (string) and the date range (`{ from, to }`, only when `year` is set) and should return a promise resolving the HTML content of the contributions page.
     The default is using @Bloggify's APIs.
   - `global_stats` (Boolean): If `false`, the global stats (total, longest and current streaks) will not be calculated and displayed. By default this is enabled.
     Since GitHub only provides the data for the last year, the streaks cannot be longer than the calendar.
   - `responsive` (Boolean): If `true`, the graph is scaled to fill the width of the container. By default this is disabled.
   - `tooltips` (Boolean): If `true`, tooltips will be shown when hovered over calendar days. By default this is disabled.
   - `cache` (Number) The cache time in seconds (default: one day). Set it to `0` to disable the cache.
   - `colors` (Array): Custom colors for the contribution levels, from no contributions to the most contributions
     (e.g. `["#ebedf0", "#ffee4a", "#ffc501", "#fe9600", "#03001c"]`). They are set as CSS variables on the container,
     so they require the bundled CSS (or CSS using the same `--color-calendar-graph-day-*` variables).
   - `year` (Number): If provided, the calendar of this year is displayed instead of the last year.
     The year is passed to the `proxy` function (as the second argument) and the proxy has to support it.

#### Return
- **Promise** A promise resolved when the calendar is rendered (errors are logged in the console).

