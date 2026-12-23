# Android audit review: GHSA-rwwr-mcmf-whxp

Reviewed 2026-12-22 for the internal Android Staging test build.

The advisory describes exponential recursion in the `parseBinary()` implementation of `plist` before 5.0.1:
https://github.com/advisories/GHSA-rwwr-mcmf-whxp

The repository locks `plist@3.1.1` through `simple-plist@1.3.1 -> xcode@4.0.0 -> @expo/config-plugins`. Inspection of the installed package confirms that this CommonJS version has no `parseBinary` export. `simple-plist` sends binary data to its separate `bplist-parser@0.3.1` dependency and uses `plist` for XML. Therefore the affected implementation described in this advisory is absent from this dependency path. The fixed `plist@5.0.1` is an ESM major release; forcing it over the current CommonJS consumer could break the Expo build.

The audit policy permits only this single advisory when the reported root packages, exact locked versions, separate binary parser dependency and absent API all match. Any changed version, new advisory, new package or exposed `parseBinary` fails the gate. This review is specific to the named advisory; it does not certify the separate binary parser. Reassess when Expo's dependency chain changes.
