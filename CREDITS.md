# 크레딧

## 배경 · 조명 (Poly Haven, CC0)
- HDRI "Snowy Forest Path 01" — https://polyhaven.com/a/snowy_forest_path_01 (배경은 톤 매핑된 JPG를 땅에 투영, 조명은 1k HDR)
- 텍스처 "Dirt"(눈 밑 흙) — https://polyhaven.com
- 모델 "Wooden Bucket 02", "Tree Stump 01" — https://polyhaven.com
- "Dry Branches Medium 01"의 나무껍질 텍스처 (나뭇가지 팔에 입힘) — https://polyhaven.com

## 나뭇잎 (ambientCG, CC0)
- LeafSet007, LeafSet011, LeafSet028, LeafSet030 — https://ambientcg.com (바스락에서 쓰던 잎 그림을 그대로 가져옴)

## 당근 (Sketchfab, CC BY 4.0 — http://creativecommons.org/licenses/by/4.0/)
- "Carrot 01 — Photogrammetry 3D Scan" by scanwow — https://sketchfab.com/3d-models/carrot-01-photogrammetry-3d-scan-defbbb68b297457da7ce61379927ceda

실제 당근을 3D 스캔한 모델이에요.

## 코드로 만든 것
- 눈 텍스처 (새 눈 · 뭉친 눈, `tools/gen-snow.mjs`), 눈 반짝임
- 눈밭 (밟으면 발자국, 굴리면 눈을 퍼 담아 땅이 드러남), 울퉁불퉁한 눈덩이
- 벙어리장갑 · 패딩 소매, 석탄, 웃는 입, 목도리, 털모자, 끝이 갈라진 나뭇가지 팔
- 뜨개 무늬 (메리야스 · 고무단 · 방울 보풀, `js/knit.js`)
- 내리는 눈 · 입김 · 눈가루
- 모든 소리 (Web Audio 합성: 뽀득 발소리, 굴리는 소리, 꾹꾹, 바람, 새)

## 라이브러리
- three.js r171 (MIT) — `vendor/`
