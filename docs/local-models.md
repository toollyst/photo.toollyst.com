# 로컬 모델: 사진을 이해하고 고치는 전용 모델 (계획 2026-10-08)

LLM(Claude)은 "무엇을, 어디를, 얼마나"를 정하는 데 강하고, 픽셀을 만드는 데는 약합니다. 얼굴의 윤곽을 찾고, 물체를 지운 자리를 메우고, 사진을 키우는 일은 전용 모델이 훨씬 잘합니다. 이 문서는 그런 모델을 **사용자의 기기에서** 돌려 사람의 화면과 외부 AI가 같이 쓰게 하는 계획입니다. 사진은 여전히 기기를 떠나지 않습니다. 이것은 클라우드에서 도는 포토샵의 생성 기능과 다른 점입니다.

- 무거운 모델은 desktop 앱이 먼저입니다. 데이터 폴더에 수 GB를 둘 수 있고, CoreML·Metal로 돌리며, 창과 다른 프로세스에서 돕니다.
- 작은 모델(수 MB–수십 MB)은 지금의 `cutout`처럼 웹에서도 돕니다. 같은 레이어, 같은 편집이고 실행하는 곳만 다릅니다.
- [desktop-strategy.md](desktop-strategy.md)의 원칙(모델은 "무엇을", 앱은 "어떻게"; 엔진 → 순수 편집 → 스키마 UI → 스키마 MCP)을 그대로 따릅니다.

## 1. 세 가지 일, 세 가지 방식

모델이 하는 일은 세 종류이고, 문서에 남는 방식이 다릅니다.

| 종류 | 모델이 주는 것 | 문서에 남는 것 | 다시 고치기 | 예 |
| --- | --- | --- | --- | --- |
| **이해** | 구조: 얼굴과 랜드마크, 사람, 하늘·머리카락·피부 영역, 물체, 깊이 | 아무것도 없음. 대상의 이름과 자리(`face`, 앵커 점)만. 분석은 캐시 | 그대로. 아래 사진이 바뀌면 다시 분석 | 얼굴 다듬기, "하늘만 밝게", "왼쪽 사람 골라" |
| **변환** | 픽셀. 같은 입력이면 같은 결과 | 레이어(`heavy`)와 그 값. 결과는 캐시 | 값을 바꾸고 숨기고 지움(비파괴) | 지우기(채우기), 키우기, 노이즈 없애기, 누끼 |
| **생성** | 픽셀. 매번 다르고 느림 | 구운 그림(에셋, Pixels 레이어)과 프롬프트·seed·모델 | "다시 만들기"(새 seed), 후보 중 고르기, 마스크·불투명도 | 생성 채우기, 바깥 넓히기, 배경 바꾸기 |

이해 모델이 가장 중요합니다. 사람과 AI가 말하는 **이름**("얼굴", "하늘", "강아지")을 픽셀로 바꿔 주기 때문입니다. 변환·생성 모델도 "어디에"를 이해 모델에서 받습니다.

## 2. 모델 고르기

2026-10-08에 조사했습니다. 라이선스는 공식 저장소·모델 카드에서 봤지만, **넣을 때 그 모델의 카드를 다시 확인하고 커밋을 고정합니다**. 속도는 대부분 추정이므로 단계마다 실제 Mac(8 GB M1, 16 GB)에서 잽니다. 수익이 광고라 상업적 사용이 되는 것만 고릅니다.

### 이해

| 일 | 먼저 | 대신 | 라이선스·크기·실행 |
| --- | --- | --- | --- |
| 얼굴 찾기와 랜드마크 | MediaPipe Face Landmarker(점 478개, 표정 52개) | Apple Vision 얼굴 랜드마크(76점) | Apache-2.0, 3.6 MB, 렌더러 WASM·WebGL(웹도). 단체 사진의 작은 얼굴은 YuNet(MIT, 75k 파라미터)으로 먼저 찾고 얼굴마다 메시 |
| 얼굴 부분(피부·머리카락·눈·입술) | 메시의 다각형 + MediaPipe Hair·Selfie Multiclass 분할 | — | Apache-2.0, 수십 ms. 이도 입술 안쪽 다각형 + 밝기. 19종 얼굴 분할(SegFace, BiSeNet)은 가중치는 MIT지만 연구용 데이터(CelebAMask-HQ)로 배워서 쓰지 않음 |
| 몸 자세 | MediaPipe Pose(점 33개, 사람 마스크) | Apple Vision 자세(19점), RTMW(133점, 데이터 조건 확인 필요) | Apache-2.0, 3–26 MB. "다리 길게·허리"는 점 + 사람 마스크로 충분 |
| 클릭·상자로 고르기 | SAM 2.1 (tiny–base+) | EdgeTAM | Apache-2.0, 150–320 MB. 인코더 한 번(0.3–1초 추정) 뒤 클릭마다 수십 ms |
| 글로 찾기("강아지", "왼쪽 사람") | SAM 3.1(16 GB 이상: 글 한 줄 → 모든 개체의 마스크) | Grounding DINO-Tiny 또는 OWLv2 → SAM 2.1 | SAM 3는 SAM License(상업 가능, 사용 제한·고지 조건), 약 1.5 GB fp16, M 시리즈 0.5–2초. 대신은 Apache-2.0 |
| 피사체·배경(누끼) | BiRefNet(lite 44M, 머리카락까지) | Apple Vision 피사체·사람 마스크, BEN2 | MIT, fp16 약 90 MB. 지금의 U²-Netp를 desktop에서 바꿈 |
| 하늘·풀·물·건물 | EoMT(ADE20K 150종) | OneFormer·Mask2Former | 코드 MIT. ADE20K 데이터 조건은 업계 공통의 회색 지대라 확인 필요. 하늘만이면 SAM 3에 "sky"로도 |
| 깊이 | Depth Anything V2 **Small** | Depth Anything 3 **Base** | Apache-2.0, 25M–120M, 0.1–0.3초. Base 이상(V2)·Large 이상(3)은 비상업 |
| 장면 글(선택) | Florence-2-base | Qwen3.5-2B/4B(MLX) | MIT 0.5 GB / Apache-2.0. Claude가 그림을 볼 수 있으므로 꼭 필요하지는 않음: 토큰을 아낄 때만 |

**Apple Vision**은 macOS에 들어 있어 받을 것도 라이선스 걱정도 없고 Neural Engine에서 돕니다(얼굴 랜드마크, 사람·개체별 사람 마스크, 피사체 마스크, 자세, 동물). 작은 Swift 도우미 하나로 부르며, desktop에서 M1의 기본값이나 대신으로 씁니다.

### 변환

| 일 | 먼저 | 대신 | 라이선스·크기·속도 |
| --- | --- | --- | --- |
| 지우기(글 없음) | LaMa(big-lama) | MI-GAN 512 | Apache-2.0 51M, Core ML 187 MB, 0.3–1초 / MIT(가중치도), 10배 작음. 받을 것 없는 PatchMatch는 그대로 둠 |
| 키우기(×4) | Real-ESRGAN x4plus | HAT-S, Swin2SR | BSD-3, Core ML 33 MB, 타일당 약 1초. 4x-Nomos8kSC는 CC-BY-4.0(출처 표시) |
| 노이즈·흔들림 | SCUNet | NAFNet | Apache-2.0 9M / MIT. 큰 그림은 타일 |
| 흑백 → 색 | DDColor(tiny) | 생성 모델로 | Apache-2.0, ONNX 있음 |
| 얼굴 복원 | RestoreFormer++ | — | 코드 Apache-2.0, 가중치 라이선스 불분명. 가장 위험해서 맨 뒤로(아래 "피할 것") |

### 생성

| 일 | 먼저 | 대신 | 라이선스·크기·속도 |
| --- | --- | --- | --- |
| 생성 채우기·넓히기·배경·글로 고치기("해 질 녘으로") | **FLUX.2 klein 4B** (2026-01) | SDXL Inpainting 0.1 + Lightning/LCM(4–8단계) | Apache-2.0. 모델 하나가 채우기·넓히기·글로 고치기·여러 그림 참고를 다 함. 4-bit 약 4 GB, 4단계. 512² 약 9초, 1024² 30–40초(M1 Max) / OpenRAIL++-M(상업 가능, 사용 제한 고지), 약 7 GB |
| 붙인 물체의 빛 맞추기 | klein 4B에 배경을 참고로 | PCT-Net(MPL-2.0, 고전 방식) | 위와 같음 |
| 더 좋은 품질(32 GB 이상) | Qwen-Image-Edit-2511 | — | Apache-2.0이지만 20B + 7B, Q4로도 약 18 GB, 장당 수 분. 고급 선택지로만 |

### 피할 것 (비상업, 또는 닫힌 앱에 맞지 않음)

RMBG-2.0(CC BY-NC), InsightFace 가중치(SCRFD 등, 비상업), Sapiens v1(CC BY-NC), NVIDIA SegFormer 가중치, Depth Anything V2 Base 이상·3 Large 이상, YOLO-World(GPL)·YOLOE/Ultralytics(AGPL), CodeFormer(S-Lab), Harmonizer(CC BY-NC-SA), IC-Light v2, FLUX.1-dev·Fill-dev·Kontext-dev·FLUX.2-dev·FLUX.2 klein **9B**, SANA(NVIDIA GPU 전용 조건), Qwen-Image-2.1(연구용 라이선스라는 보도, 확인 필요), SD 3.5(매출 100만 달러까지만). 법무 검토가 필요한 것: Sapiens2(생체 처리·딥페이크 금지 조항이 몸 다듬기에 걸리는지), Apple Depth Pro, Moondream 3(BSL), GFPGAN(StyleGAN2 부품), 그리고 연구용 데이터로 배운 MIT 가중치 전반.

### 실행 방식: 세 갈래

| 갈래 | 무엇 | 왜 |
| --- | --- | --- |
| 렌더러(웹과 같이) | MediaPipe(얼굴·자세·머리카락), Depth Anything V2 Small, BiRefNet lite: onnxruntime-web·WebGPU | 작고 웹에서도 쓰는 것. 지금의 `cutout` 방식 |
| `utilityProcess` + onnxruntime-node(CoreML EP) | SAM 2.1/3, Grounding DINO, LaMa, MI-GAN, Real-ESRGAN, SCUNet, DDColor, BiRefNet | 창이 막히지 않고, 죽어도 창은 살고, 메모리 한계가 없음. CoreML EP는 지원하는 연산만 가속하므로 모델마다 잼(LaMa의 FFT가 위험) |
| Swift 도우미(앱과 같이 서명) | Apple Vision, Core ML `.mlpackage`(Neural Engine이 꼭 필요한 것) | 받을 것 없는 이해, 가장 빠른 길. 두 번째 코드베이스라 작게 유지 |
| 생성 도우미 | stable-diffusion.cpp(MIT, C++, Metal, GGUF: FLUX.2·Qwen Image Edit·ESRGAN) 바이너리 하나 | **Python을 싣지 않음.** mflux(MLX)가 더 빠르지만 Python 런타임 1–2 GB가 필요함. 빠른 Mac 앱(Draw Things, Pixelmator)도 Python 없이 Metal·Core ML |

메모리에 따라 고릅니다. 8 GB는 이해·변환만(글로 찾기는 Grounding DINO + SAM 2.1), 무거운 모델은 한 번에 하나. 16 GB는 klein 4B 4-bit까지(1024 px). 32 GB 이상은 Qwen-Image-Edit도 선택지입니다. 가중치는 앱에 넣지 않고 Hugging Face에서 커밋을 고정해 처음 쓸 때 받습니다.

## 3. 구조

### 모델 카탈로그와 실행

- **카탈로그**: 엔진의 `packages/engine/src/models/<id>.ts`에 모델 하나씩 둡니다. 파일 목록(Hugging Face의 커밋 고정 URL과 sha256), 크기, 라이선스, 필요한 메모리, 실행 방식, 앞뒤 처리(그림 → 텐서, 텐서 → 마스크·점)를 담습니다. 앞뒤 처리는 캔버스 없는 순수 함수라서 Vitest로 봅니다. 새 모델은 파일 하나와 등록 한 줄입니다(개방·폐쇄). URL은 AGENTS.md의 규칙대로 그 엔진 폴더에 둡니다.
- **실행은 포트로**: 레이어의 렌더러는 모델을 직접 불러오지 않고 `RenderContext.infer(modelId, inputs)`를 부릅니다. 무엇이 실행하는지는 배포판이 정합니다(의존 역전).
  - 웹: 지금 `cutout`의 방식(onnxruntime-web, jsDelivr, Cache API)을 이 포트 뒤로 옮깁니다. WebGPU가 있으면 씁니다. 작은 모델만 허락합니다.
  - desktop: 렌더 워커 → (MessagePort) → Electron `utilityProcess`. 이 프로세스가 onnxruntime-node와 CoreML EP로 이해·변환 모델을 돌리고, Apple Vision은 Swift 도우미, 생성은 stable-diffusion.cpp 도우미에 넘깁니다(§2 "실행 방식"). 창도 워커도 막히지 않고, 죽어도 다시 띄웁니다. 카탈로그의 모델마다 어느 갈래로 도는지 적고, 같은 일에 웹용과 desktop용 모델이 따로 있을 수 있습니다(누끼: 웹 U²-Netp, desktop BiRefNet).
- **모델 받기**: 기기 기능이므로 플랫폼 인터페이스입니다. `@photo/platform`에 `ModelStore`(있는지, 크기, 받기와 진행, 지우기)를 두고, 계약 테스트를 거쳐 `platform-web`(Cache API), `platform-desktop`(데이터 폴더 `models/<id>/<sha>`, 받은 뒤 해시 확인), `platform-memory`를 만듭니다. 받는 곳은 Hugging Face의 커밋 고정 URL입니다. Vercel은 아무것도 서빙하지 않습니다.
- **테스트**: 실제 모델은 받지 않습니다. 테스트용 포트(`infer`)가 정해진 랜드마크·마스크를 돌려주고, E2E는 지금의 `stubCutoutModel`처럼 대역을 씁니다.

### 장면(scene): 이해 결과를 한곳에

사진마다 "무엇이 어디에 있는지"를 한 번 분석해 캐시합니다. 입력은 "그 단계까지의 그림"(`upTo`, 영역 선택의 피사체와 같은 규칙)이고, 키는 그 그림과 모델 버전입니다.

- 처음에는 싼 것만 합니다: 얼굴 찾기와 랜드마크, 사람 마스크. 그 밖(하늘·머리카락 같은 영역, 글로 찾는 물체, 깊이)은 누가 처음 물을 때 합니다.
- 결과는 문서에 넣지 않습니다. 문서에는 **대상**만 남습니다: 종류(`face`, `person`, `sky`, `hair`, `skin`, `object`)와 고를 때의 앵커 점(0–1). 다시 분석하면 앵커에 가장 가까운 것을 고릅니다. 그래서 사진이 조금 바뀌어도(크롭 전 단계를 고쳐도) 같은 얼굴을 가리킵니다.
- 모델 버전을 올리면 결과가 조금 달라질 수 있습니다. 카탈로그 id에 버전을 넣고, 버전을 바꿀 때는 예전 문서가 예전 모델을 계속 쓸지, 새 모델로 갈지(migration)를 정합니다.

### 대상 문법: 이름 하나로 어디든

사람의 화면, MCP, 마스크, 영역 선택이 같은 대상 문법을 씁니다. 해석은 `engine-director`(문자열 → 대상)와 창의 포트(대상 → 마스크·점) 두 단계이고, 하나의 flow(`targetFlow`)를 에디터와 MCP가 같이 씁니다.

```text
face:1            장면의 첫 얼굴 (get_scene이 준 id)
face:1.eyes       그 얼굴의 부분: skin, eyes, brows, lips, teeth, hair
person:2          사람 (몸 전체)
sky, hair, skin   영역 (사진 전체에서)
subject           주인공 (지금의 피사체)
background        subject의 반대
"the red car"     그 밖은 글로 찾기 (글 → 상자 → 정확한 마스크)
```

- **살아 있는 마스크**: 마스크 종류에 `scene`(+ `maskTarget`)을 더합니다. "하늘만 밝게"는 하늘로 마스크한 보정 레이어이고, 아래 사진이 바뀌면 하늘을 다시 찾습니다. 지금의 `subject`·`background` 마스크가 이것의 특별한 경우가 됩니다.
- **영역 선택**: `selectArea`의 모양에 `target`을 더합니다(더하기·빼기·교차는 그대로). "왼쪽 사람을 빼고 배경"이 한 줄입니다.

### 얼굴·몸 다듬기: 이해 + 정해진 변형

모델이 픽셀을 만들지 않습니다. 모델은 랜드마크(점)만 주고, 변형은 우리 코드가 합니다. 그래서 결과가 늘 같고, 빠르고, 비파괴입니다.

- 엔진에 `face` 레이어를 둡니다(포토샵의 Face-Aware Liquify). 레이어 하나가 얼굴 하나이고, 값은 대상(앵커)과 사람이 쓰는 이름의 손잡이입니다: 얼굴 폭, 턱선, 턱 길이, 이마, 눈 크기, 눈 사이, 코 폭, 코 길이, 입 폭, 미소. 모두 −100–100이고 0이면 아무 일도 하지 않습니다.
- 렌더러: 랜드마크 → 손잡이마다 점이 얼마나 움직일지 → 매끈한 변위장 → 지금의 리퀴파이와 같은 `LiquifyField`·`displacePixels`(`render/liquify.ts`). 새 리샘플링 코드는 없습니다.
- **배경을 지킵니다**: 리퀴파이로 얼굴을 줄이면 뒤의 문틀이 휘어 티가 납니다. 변위장을 사람 마스크 밖에서는 0으로 줄이고, 마스크 경계에서 부드럽게 이어 붙입니다.
- 몸(`body`: 다리 길이, 허리, 어깨)은 포즈 모델의 점으로 같은 방식입니다. 얼굴 다음에 합니다.
- 피부 보정(잡티는 지금의 `heal` 스팟, 피부 결은 `face:1.skin` 마스크의 부드럽게)도 대상 문법으로 이어집니다. 새 레이어가 아닙니다.

### 생성: 굽기와 같은 길

생성은 F1의 굽기(`bakeFlow`)와 같은 모양의 flow 하나(`generateFlow`)입니다. 문서를 읽고 → 창의 포트 `generate({ image, mask, prompt, seed, variants })`가 그리고 → 결과를 에셋으로 두고 → 마스크한 Pixels 레이어를 넣는 순수 편집(Undo 하나)입니다.

- 레이어는 어떻게 만들어졌는지를 값으로 가집니다(`generated: { model, prompt, seed }`). 그래서 "다시 만들기"는 같은 프롬프트, 새 seed입니다.
- 후보를 여럿(기본 3장) 만들고 레이어가 모두 에셋으로 갖습니다. 사람이나 AI가 고르면(`variant`) 그 그림이 보입니다.
- 바깥 넓히기는 캔버스를 키우는 단계(지금의 크롭·크기)와 생성 채우기를 이은 편집입니다.

### 오래 걸리는 일

- 진행은 지금처럼 `context.status('…')`로 캔버스에 보이고, 데스크톱의 AI 표시(구체)가 움직입니다.
- MCP 호출은 끝날 때까지 기다리고, 그동안 진행 알림(progress notification)을 보냅니다. 2분을 넘을 수 있는 일(큰 생성)은 바로 "만드는 중"으로 답하고, 같은 호출을 다시 하면 결과를 줍니다.
- 모델이 없으면 받기를 먼저 묻습니다(크기와 함께). 에이전트에게는 "모델이 필요합니다: 1.2 GB, 사람이 허락해야 합니다"로 답하고, 사람이 허락하면 이어 갑니다.

## 4. UI/UX: 모델이 보이지 않게

새 화면(desktop v1: AI 영역 + Beginner 편집, 나중에 Pro)을 설계할 때 쓰는 원칙입니다. 지금 화면에 버튼을 더하지 않습니다.

1. **모델 이름은 보이지 않습니다.** 사람은 "얼굴", "하늘", "지우기", "더 크게"를 봅니다. BiRefNet·SAM 같은 이름은 설정의 "모델" 목록(크기·지우기)에만 있습니다.
2. **사진이 스스로 알아봅니다.** 사진을 열면 뒤에서 장면을 분석합니다(싼 것만). 캔버스에서 사람·얼굴·하늘 위에 커서를 두면 지금의 레이어 고르기(`CanvasPicker`)처럼 윤곽과 이름이 나오고, 누르면 그 대상이 골라집니다. 레이어를 고르는 것과 같은 동작이라 배울 것이 없습니다.
3. **고른 것이 할 일을 정합니다.** Beginner의 맥락 막대(레이어 종류마다의 등록부)를 대상에도 엽니다.
   - 얼굴: 얼굴 폭·턱선·눈 크기의 손잡이 셋. "모든 설정"을 펼치면 나머지.
   - 사람·물체: 지우기, 따로 떼기(새 레이어), 그것만 보정.
   - 하늘·배경: 바꾸기(생성), 그것만 보정, 흐리게(깊이).
   - 영역: 지우기, 채우기(글로), 넓히기.
4. **AI와 사람이 같은 손잡이를 씁니다.** "얼굴 조금 작게"라고 말하면 AI가 `face` 레이어를 제안하고, 제안 바와 함께 그 얼굴의 맥락 막대가 AI가 고른 값으로 열립니다. 사람은 Accept하거나 손잡이를 조금 옮깁니다. AI는 시작점을 정하고 사람은 마무리합니다.
5. **생성은 고르는 경험입니다.** 후보 3장이 사진 위에서 바로 바뀌어 보이고(좌우로 넘김), "다시 만들기"는 같은 자리에 있습니다.
6. **받기는 일 앞에서 한 번.** 처음 지우기를 누르면 그 자리에서 "지우기 모델 52 MB를 받습니다"와 진행이 보입니다. 받은 뒤에는 오프라인으로 됩니다. 생성처럼 큰 묶음은 기기 메모리를 먼저 보고, 모자라면 "이 Mac에서는 느립니다"라고 말합니다.
7. **웹은 Mac 앱을 권하는 자리입니다.** 웹에서 생성을 누르면 `/desktop`으로 이어집니다("생성 채우기는 Mac 앱에서, 기기 안에서").

## 5. 외부 AI가 쓰게

새 도구는 provider에 더하면 `run`의 메서드와 `help`에 저절로 들어갑니다. 목록(`LISTED_TOOLS`)에는 넣지 않습니다.

| 도구 | 하는 일 | 돌려주는 것 |
| --- | --- | --- |
| `get_scene { photoId, find? }` (read) | 장면 요약. `find: "the red car"`면 글로 찾기 | 짧은 글(아래 예), 대상 id |
| `reshape_face { face, ...손잡이 }` | `face` 레이어를 더하거나 고침 | 바뀐 것 + 잰 변화("얼굴 폭 −4.8%") |
| `select_area`·마스크의 `target` | 대상 문법으로 고르기·마스크 | 지금과 같음 |
| `retouch { remove: target }` | 대상을 지우고 채움(모델) | 바뀐 것 |
| `upscale`·`denoise`·`relight` 등 | 변환 레이어 | 바뀐 것 |
| `generate { target \| area, prompt, variants }` | 생성 채우기·넓히기·배경 | 레이어 id, 후보 수 |
| `pick_variant { stepId, variant }` | 후보 고르기 | 바뀐 것 |

`get_scene`은 짧게 시작합니다(보통 300자 아래).

```text
1200×1600, portrait photo
face:1 main · center-top · 24% of width · frontal · smiling
face:2 left edge · 9% · turned left
person:1 has face:1 · person:2 has face:2 (cut by the left edge)
sky 18% (top) · background busy
```

- **눈 대신 숫자**: 고친 결과에는 잰 변화를 붙이고, `check`에 항목을 더합니다: `reshape-strong`(손잡이가 자연스러운 범위를 넘음), `background-warped`(사람 밖이 휨), `seam`(채운 경계가 튐).
- **확인은 작게**: `render_photo { region: "face:1" }`처럼 대상 이름으로 그 부분만 봅니다. 사진 전체보다 토큰이 적고 더 자세합니다.
- 토큰 상한은 `tokens.test.ts`에 대표 작업 하나("얼굴을 조금 작게")를 더해 지킵니다.

## 6. 애매한 말: "얼굴을 조금 더 작게 해줘"

이 한 문장에 애매한 것이 넷 있습니다. 하나씩 앱이 풀어 줘야 LLM이 매번 같은 답을 냅니다.

| 애매한 것 | 앱이 주는 것 | 정하는 규칙 |
| --- | --- | --- |
| **누구?** 얼굴이 여럿이면 | `get_scene`의 `main`(가장 크고 가운데) | 하나면 그것. 여럿이면 `main`에 하고 다른 얼굴은 한 줄로 말함. 비슷한 크기 둘이면 둘 다 묻지 말고 `main`에 한 뒤 "다른 분도 할까요?" |
| **무엇?** 얼굴 폭? 턱? 머리 전체? | 사람의 말로 이름 지은 손잡이와 말 → 손잡이 표(`help("face")`) | "얼굴 작게·갸름하게·브이라인"은 얼굴 폭 + 턱선(+ 턱 조금). 한국어 셀카 앱의 뜻이 그렇습니다. 머리 전체를 줄이는 "소두"는 `headScale`(몸에 대한 머리 비율)로 따로 |
| **얼마나?** "조금" | 손잡이 단위를 눈으로 맞춘 눈금 | 살짝 15 · 조금 25 · 보통 35 · 많이 50 · 아주 70. 손잡이마다 "자연스러운 끝"을 두고 넘으면 `check`가 알림 |
| **"더"?** 이미 고쳤으면 | 지금 값(`get_photo`의 그 레이어) | "더"·"조금만 덜"은 지금 값에서 ± 한 칸(10). 새 레이어를 쌓지 않고 같은 레이어를 고침(`reshape_face`가 같은 얼굴의 레이어를 찾아 고침) |

- **묻기보다 보여 주기**: 기본 모드가 제안(Propose)이라, 틀려도 사람이 Accept 전에 봅니다. 그래서 대상이 정말 갈리지 않으면 묻지 않고 가장 흔한 뜻으로 제안하고, 다른 뜻을 한 줄로 말합니다("턱선만 줄였습니다. 머리 전체를 줄이려면 말해 주세요").
- **눈금은 사람에게 맞춥니다**: 손잡이 25가 어느 얼굴에서나 비슷하게 "조금"으로 보이도록, 값은 픽셀이 아니라 얼굴 크기에 대한 비율로 정하고 사진 몇 장으로 맞춥니다. 25 = 얼굴 폭 약 4%, 50 = 약 8%처럼 잰 값을 `help("face")`에 적어, AI가 결과의 잰 변화와 비교할 수 있게 합니다.
- **어디에 쓰나**: 말 → 손잡이 표와 눈금은 `help("face")`(필요할 때만 읽음). `DIRECTOR_INSTRUCTIONS`에는 한 줄만 더합니다: "대상은 get_scene의 id로, 여럿이면 main; 정도: 살짝 15·조금 25·많이 50; 묻기 전에 제안". 1.5 KB 상한 안에 넣습니다.
- **같은 생각이 다른 말에도**: "하늘을 더 극적으로"(대상 `sky` + 보정 레시피 + 정도), "배경 정리해 줘"(대상 `background` + 지우기 후보를 `get_scene`이 나열), "사진 선명하게"(전체 + `denoise`/`sharpen` 정도)도 누구 · 무엇 · 얼마나 · 더로 풉니다. 새 기능을 만들 때 이 넷의 답을 같이 정합니다.

한 번에 끝나는 모습(제안 모드):

```js
const s = await photo.getScene({ photoId })        // face:1 main …
const r = await photo.reshapeFace({ photoId, face: 'face:1', faceWidth: -25, jawline: -20 })
return { changed: r.measured, check: await photo.check({ photoId, only: ['reshape-strong', 'background-warped'] }) }
```

모델이 받는 것은 장면 몇 줄, 잰 변화 한 줄, 문제가 없다는 한 줄입니다. 그림은 사람이 제안 바에서 봅니다.

## 7. 단계

| 단계 | 무엇 | 끝의 확인 |
| --- | --- | --- |
| M0 기반 | 모델 카탈로그, `RenderContext.infer`, `ModelStore`(웹·desktop·메모리, 계약 테스트), desktop의 `utilityProcess` 실행기, `cutout`을 포트 뒤로 옮김 | 지금의 누끼가 웹·desktop에서 그대로, desktop은 더 좋은 모델로 |
| M1 장면과 대상 | 얼굴·랜드마크·사람 마스크, 영역(하늘·머리카락·피부), 글로 찾기 + 클릭 분할, `get_scene`, 대상 문법, `scene` 마스크, `select_area`의 `target` | "하늘만 밝게", "왼쪽 사람 골라"가 한 호출 |
| M2 얼굴 다듬기 | `face` 레이어, 말 → 손잡이 표와 눈금, `reshape_face`, `check` 항목, 벤치 작업 "얼굴 조금 작게" | 벤치에서 한두 호출로 자연스러운 결과 |
| M3 지우기·고치기 | 모델 채우기(`inpaint`의 방식에 `model`), 키우기, 노이즈 없애기, 깊이로 배경 흐림, 몸 다듬기 | 큰 물체 지우기가 PatchMatch보다 나음(비교 그림) |
| M4 생성 | FLUX.2 klein 4B를 stable-diffusion.cpp로 시험(16 GB M1/M2에서 512·768·1024 px의 시간과 최대 메모리), 생성 묶음(선택해서 받음, 메모리 확인), `generateFlow`, 후보(작게 만들고 고른 것만 원본 크기), 넓히기·배경 바꾸기 | 16 GB Mac에서 1분 안에 후보 3장 |

넣기 전에 정리할 것: 라이선스 고지(Apache NOTICE, CC-BY 출처, OpenRAIL 사용 제한을 사용자에게 전함)를 앱의 "모델" 목록과 `/desktop` 페이지에 두고, 법무 검토가 필요한 것(위 "피할 것"의 뒷부분)은 쓰기 전에 정합니다.

각 단계는 지금의 계약 그대로입니다: 엔진 → 순수 편집과 Vitest → 스키마 UI → MCP(저절로) → 한국어 → 테스트. 화면은 새 화면 설계에서 붙입니다.
