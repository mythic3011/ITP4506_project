# Capture the showroom

Use a fresh data directory so the service loads the current sample catalog. Run from the repository root after installing both sets of dependencies:

```sh
capture_data_dir="$(mktemp -d)"
DATA_DIR="$capture_data_dir" npm --prefix web run client
```

Sign in with a disposable sample account. Filter the showroom, open a vehicle and save it to the wishlist. The demo linked in the [project overview](../README.md) uses an isolated database and a locally saved crop of the project screenshot for the Equinox photo.

For a headless capture, wait for the selected cards and their photos to finish loading before taking a screenshot or starting the recording. For example, in a Playwright test with `expect` available:

```js
await expect(page.locator("main .plate h2")).toHaveText(expectedModels);
const photos = page.locator("main .plate img");
await expect(photos).toHaveCount(expectedModels.length);
await photos.evaluateAll((images) => Promise.all(images.map((image) => image.decode())));
```

In the sample catalog, the F-150 is a Truck and both Jettas are Sedans. Check the filtered results before recording. Close the service and remove the disposable directory when finished.
