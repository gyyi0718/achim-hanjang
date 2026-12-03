# 아침한장 · 치매 어르신 실종 대비 카드

어르신이 나가시기 전에 옷차림 사진을 한 장 찍어 두면, 브라우저 안의 AI가 모자·상의·하의·신발·가방의 색과 종류를 글로 정리해 둡니다. 실종되면 112 신고 문장, 실종 전단 이미지, 가족이 나눠 확인할 장소 목록이 1분 안에 만들어집니다.

- 서비스 주소: https://gyyi0718.github.io/achim-hanjang/
- 2026 일상의 편리를 위한 AI서비스 개발 공모전 출품작

## 어떻게 작동하나요

1. **옷 부위 분할**: SegFormer-B2 의류 분할 모델(`Xenova/segformer_b2_clothes`)이 사진에서 모자, 상의, 하의, 신발, 가방, 목도리 영역을 픽셀 단위로 나눕니다.
2. **대표 색**: 부위마다 픽셀을 Lab 색공간에서 k-평균으로 묶고, 가장 큰 무리의 색을 한국어 색 이름표에서 가장 가까운 이름으로 바꿉니다.
3. **옷 종류**: 부위 바깥을 회색으로 가린 뒤 CLIP(`Xenova/clip-vit-base-patch32`) 영상 임베딩을 만들고, 미리 계산해 둔 옷 종류 설명문 임베딩(`text_emb.json`)과 비교합니다. 하의는 분할 모델의 바지·치마 구분을 따릅니다.
4. AI 확신도가 낮으면 "확인해 주세요"를 띄우고, 가족이 눌러서 고칠 수 있습니다.

## 개인정보

AI 모델은 처음 한 번 내려받아(약 120MB) 브라우저 안에서 실행됩니다. 사진과 어르신 정보는 서버로 보내지 않고 그 기기의 브라우저 저장소에만 둡니다. 시연 사진(`demo/`)은 AI로 만든 가상 인물입니다.

## 파일

| 파일 | 내용 |
|---|---|
| `index.html`, `style.css` | 화면 |
| `app.js` | 화면 동작, 저장, 112 문장, 전단, 확인 목록 |
| `ai.js` | 분할·색·종류 분석 (브라우저와 Node 공용) |
| `labels.js` | 옷 종류 후보와 영어 설명문 |
| `text_emb.json` | 설명문 CLIP 임베딩 (`tools/make_emb.mjs`로 생성) |

## 사용한 공개 모델·라이브러리

- [transformers.js](https://github.com/huggingface/transformers.js) 3.8.1 (Apache-2.0)
- [mattmdjaga/segformer_b2_clothes](https://huggingface.co/mattmdjaga/segformer_b2_clothes): 모델 카드가 [NVlabs SegFormer 라이선스](https://github.com/NVlabs/SegFormer/blob/master/LICENSE)를 따르도록 안내합니다(비상업 연구·평가 용도). 이 출품작은 비영리 공모전 시연용입니다. 상용화하려면 상업 이용이 가능한 분할 모델로 바꿔야 합니다. ONNX 변환본 Xenova/segformer_b2_clothes 사용
- [openai/clip-vit-base-patch32](https://huggingface.co/openai/clip-vit-base-patch32) (OpenAI CLIP, MIT), ONNX 변환본 Xenova/clip-vit-base-patch32

AI 결과는 틀릴 수 있습니다. 이 서비스는 112 신고를 대신하지 않습니다.
