# Sigil Science

[Visit the site](https://sigilscience.com/) · [Try a busy morning](https://sigilscience.com/?at=2027-01-07T10:42) · [Latest release](https://github.com/penguinmd/sigil-science-landing/releases/latest)

The seal on the homepage is a surgical schedule. Each ring represents a room, each arc a patient, and each gap a turnover. The red hand shows the time in San Diego.

![The Sigil Science seal with a clock hand crossing six rings of scheduled cases](../assets/share.jpg)

Choose **Open the seal** to unfold the schedule. Delay a surgeon or move a case, then choose **Re-plan the day** to see how waiting time and overtime change. The examples use invented patients and run entirely in the browser.

## Preview

Open `index.html` directly, or run this command from the repository root.

```sh
python3 -m http.server 8790 --bind 127.0.0.1
```

Open [the local site](http://127.0.0.1:8790/) or [the same morning on every run](http://127.0.0.1:8790/?at=2027-01-07T10:42). The site has no build step. It serves both fonts and their licenses from `assets/fonts/`.

## Test

The scheduler lives in `assets/day.js`. The renderer in `assets/seal.js` uses WebGL 2 with a 2D canvas fallback. The page controls and animation live in `assets/stage.js`.

The browser tests use a global Playwright installation. The first release was tested with Node.js 26 and Playwright 1.66.1.

```sh
npm install --global playwright@1.66.1
playwright install webkit
node --test _tests/
```

For the scheduler alone, run `node --test _tests/day.test.js`. To check touch behavior on a phone, tap a case for its label, swipe to scroll, then hold a case briefly and drag it. Only the drag should move the case.

## Release

GitHub Pages publishes the repository root from `main` to [sigilscience.com](https://sigilscience.com/). Merging a pull request deploys the site. Keep repository documents in `.github/` and tests in `_tests/` so they stay off the website.

1. On a branch, update the `version` meta tag in `index.html`, `privacy.html` and `terms.html` to the same `X.Y.Z` value. Run the full test suite.
2. After the release pull request merges, confirm the Pages build used that merge commit. Check the three live pages, the schedule and both policy links.
3. Create an annotated `vX.Y.Z` tag on the verified commit and publish the GitHub release from that tag.

To check the deployed version, run `curl -fsS https://sigilscience.com/ | grep 'name="version"'`.
