# On-device inference

The build downloads pinned upstream distributions. See ci/models.json for exact URLs and SHA-256 digests. The APK includes Apache 2.0 license text in assets/tf-license.txt.

* Tesseract4Android, Tesseract OCR and tessdata_fast (English and Simplified Chinese). Apache 2.0. https://github.com/adaptech-cz/Tesseract4Android and https://github.com/tesseract-ocr/tessdata_fast
* TensorFlow Lite and MobileNet v1 quantized image classification. Apache 2.0. https://github.com/tensorflow/tensorflow
* Vosk Android and Vosk small English 0.15 and Chinese 0.22 models. Apache 2.0. https://alphacephei.com/vosk/models
* Java Native Access 5.13.0 used under Apache 2.0. https://github.com/java-native-access/jna
* Tesseract4Android includes Leptonica, libjpeg and libpng. The underlying notices and sources are available in the upstream distribution at https://github.com/adaptech-cz/Tesseract4Android

## Offline places

The Android build keeps the following locations on the phone. The build script ci/places.py pins revisions and checks the data hashes. The file assets/places-notices.txt contains these credits and the applicable license notices.

* GeoNames, https://www.geonames.org/ via https://github.com/datasets/world-cities, CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/). Grouped by country and first-level region, omitting IDs and duplicate names. Country names mapped to codes with https://github.com/datasets/country-list.
* https://github.com/modood/Administrative-divisions-of-China (WTFPL 2.0). Districts regrouped under municipalities.
* https://github.com/airyland/china-area-data (MIT). Hong Kong and Macao districts.
* https://github.com/donma/TaiwanAddressCityAreaRoadChineseEnglishJSON (MIT). City and district names.
