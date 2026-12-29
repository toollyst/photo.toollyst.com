# 로컬 모델: 사진을 이해하고 고치는 전용 모델 (계획 2026-10-08)

LLM(Claude)은 "무엇을, 어디를, 얼마나"를 정하는 데 강하고, 픽셀을 만드는 데는 약합니다. 얼굴의 윤곽을 찾고, 물체를 지운 자리를 메우고, 사진을 키우는 일은 전용 모델이 훨씬 잘합니다. 이 문서는 그런 모델을 **사용자의 기기에서** 돌려 사람의 화면과 외부 AI가 같이 쓰게 하는 계획입니다. 사진은 여전히 기기를 떠나지 않습니다. 이것은 클라우드에서 도는 포토샵의 생성 기능과 다른 점입니다.

- **크로스플랫폼입니다.** 웹(모든 브라우저, 폰 포함)과 desktop(Electron: macOS, Windows, Linux), 나중의 다른 배포판이 같은 모델을 씁니다. 한 OS에만 있는 모델이나 API(Apple Vision, Core ML 전용 모델, Windows ML 내장 모델 등)는 쓰지 않습니다.
- **같은 문서는 어디서나 같은 결과입니다.** 어떤 모델을 쓰는지는 레이어의 값이라 문서에 남고, 플랫폼이 몰래 바꾸지 않습니다. 플랫폼마다 다른 것은 실행기와 가속(WebGPU, CoreML, DirectML, CUDA, CPU)뿐입니다. 그 기기에서 못 돌리는 모델이면 다른 모델로 대신하지 않고 "이 기기에서는 못 합니다/느립니다"라고 말합니다.
- 무거운 모델(수백 MB–수 GB)은 desktop이 먼저입니다. 데이터 폴더에 둘 수 있고, 창과 다른 프로세스에서 그 OS의 GPU로 돕니다. 작은 모델(수 MB–수십 MB)은 지금의 `cutout`처럼 웹에서도 돕니다.
- [desktop-strategy.md](desktop-strategy.md)의 원칙(모델은 "무엇을", 앱은 "어떻게"; 엔진 → 순수 편집 → 스키마 UI → 스키마 MCP)을 그대로 따릅니다.
- **생성은 뺐습니다**(사용자, 2026-10-23: "생성이거 빼라 별로다"). 2026-10-22에 만든 것(생성형 채우기·변형·확장·배경 생성·참조 이미지, `generated` 레이어, 모델 항목 `generate`의 FLUX.2 klein 4B, stable-diffusion.cpp, 플랫폼의 `ImageGenerator`)은 코드에서 지웠습니다. 아래의 생성 모델·`generateFlow`·M4는 그때의 계획으로만 남깁니다. 지우기(LaMa)·누끼·얼굴·키우기·노이즈·색 입히기는 그대로입니다.

## 1. 세 가지 일, 세 가지 방식

모델이 하는 일은 세 종류이고, 문서에 남는 방식이 다릅니다.

| 종류 | 모델이 주는 것 | 문서에 남는 것 | 다시 고치기 | 예 |
| --- | --- | --- | --- | --- |
| **이해** | 구조: 얼굴과 랜드마크, 사람, 하늘·머리카락·피부 영역, 물체, 깊이 | 대상의 이름과 자리(`face`, 앵커 점), 그리고 마지막 분석 결과(점·마스크, 에셋) | 그대로. 아래 사진이 바뀌면 다시 분석 | 얼굴 다듬기, "하늘만 밝게", "왼쪽 사람 골라" |
| **변환** | 픽셀. 같은 입력이면 같은 결과 | 레이어(`heavy`)와 그 값. 결과는 캐시 | 값을 바꾸고 숨기고 지움(비파괴) | 지우기(채우기), 키우기, 노이즈 없애기, 누끼 |
| **생성** | 픽셀. 매번 다르고 느림 | 구운 그림(에셋, Pixels 레이어)과 프롬프트·seed·모델 | "다시 만들기"(새 seed), 후보 중 고르기, 마스크·불투명도 | 생성 채우기, 바깥 넓히기, 배경 바꾸기 |

이해 모델이 가장 중요합니다. 사람과 AI가 말하는 **이름**("얼굴", "하늘", "강아지")을 픽셀로 바꿔 주기 때문입니다. 변환·생성 모델도 "어디에"를 이해 모델에서 받습니다.

## 2. 모델 고르기

2026-10-08에 조사했고, 아래 표의 모델은 모두 **상업적으로 쓸 수 있는지 1차 출처(GitHub LICENSE, Hugging Face 모델 카드와 LICENSE, MediaPipe 모델 카드)의 원문으로 확인했습니다.** 코드, 가중치, 실제로 받을 변환 파일(ONNX·GGUF)의 라이선스를 따로 봤습니다(아래 "라이선스 확인"). 라이선스는 커밋마다 바뀔 수 있으므로 커밋을 고정하고, 버전을 올릴 때 다시 봅니다. 속도는 대부분 추정이고 Apple Silicon 숫자가 많으므로, 단계마다 플랫폼별로 낮은 기기와 보통 기기에서 잽니다(웹: 폰과 노트북의 Chrome·Safari·Firefox; macOS: 8 GB M1·16 GB; Windows: 내장 GPU·VRAM 8 GB GPU; Linux: CPU·CUDA). 수익이 광고라 상업적 사용이 되는 것만 고릅니다.

### 이해

| 일 | 먼저 | 대신 | 라이선스(확인)·크기·실행 |
| --- | --- | --- | --- |
| 얼굴 찾기와 랜드마크 | MediaPipe Face Landmarker(점 478개, 표정 52개) | — | Apache-2.0(세 모델 카드 모두), 3.6 MB. `@mediapipe/tasks-vision`(Apache-2.0, WASM·WebGL)이 브라우저와 desktop 창에서 같게 돎. 단체 사진의 작은 얼굴은 BlazeFace **full-range** 검출기(Apache-2.0, 1.1 MB)를 640 px 타일로 돌려 먼저 찾고(합성 24명 사진에서 28 px 얼굴 23/24), 얼굴마다 3배 상자를 512 px로 잘라 메시. YuNet(MIT)은 WIDER FACE(CC BY-NC-ND)로 배워 학습 데이터 문제가 있음 |
| 얼굴 부분(피부·머리카락·눈·입술) | 메시의 다각형 + MediaPipe Hair·Selfie Multiclass 분할 | — | Apache-2.0(모델 카드), 수십 ms. 이도 입술 안쪽 다각형 + 밝기. 19종 얼굴 분할(SegFace, BiSeNet)은 연구용 데이터(CelebAMask-HQ)로 배워서 쓰지 않음 |
| 몸 자세 | MediaPipe Pose(점 33개, 사람 마스크) | RTMW(133점, ONNX) | Apache-2.0(모델 카드), 3–26 MB / RTMW는 mmpose의 Apache-2.0(가중치 따로 적힌 것 없음). "다리 길게·허리"는 점 + 사람 마스크로 충분 |
| 클릭·상자로 고르기 | SAM 2.1 **small**(46M) | EdgeTAM(인코더 9.7 MB, 낮은 기기) | 둘 다 코드·가중치 Apache-2.0, ONNX(`onnx-community`)도 Apache. fp16 약 92 MB(인코더 81 MB + 디코더 10 MB). 인코더 한 번(0.3–1초 추정) 뒤 클릭마다 수십 ms. 경계는 상자를 1.2배로 잘라 BiRefNet_lite로 다듬음 |
| 글로 찾기("강아지", "왼쪽 사람") | **Florence-2-base-ft** → SAM 2.1 small → 상자 안 BiRefNet | Grounding DINO-Tiny("모든 X") → SAM 2.1 | Florence-2 MIT, 약 357 MB(WebGPU에서 도는 조합이 공개돼 있음). 구절로 찾기가 RefCOCO 92.6으로 Grounding DINO-T(약 50, 미확인)보다 훨씬 나음. 한 모델이 장면 목록(`<DENSE_REGION_CAPTION>`)과 글자 위치(`<OCR_WITH_REGION>`)도 줌 / Grounding DINO Apache-2.0. 작은 기기·웹에서도 돌아 **어디서나 같은 모델**. SAM 3.1(글 한 줄 → 모든 개체 마스크, 더 정확)은 상업 가능하지만 조건이 많아(아래) 정리한 뒤의 선택지 |
| 피사체·배경(누끼) | BiRefNet(lite 44M, 머리카락까지) | BEN2 Base | 둘 다 MIT(ONNX도). fp16 **114.5 MB**. `onnx-community`의 1024 변환은 WebGPU에서 안 돎(Split 출력 32개, GatherND가 WASM 메모리 부족) → 가중치는 같고 그래프만 고친 MIT 변환(`jiabins0303/birefnet-lite-1024-webgpu`, 브라우저 약 3.4초)을 우리 저장소에 다시 올려 씀. WebGPU가 없으면 512 변환이나 U²-Netp. 지금의 U²-Netp(Apache-2.0) 다음 모델: 새 레이어부터 BiRefNet, 예전 문서는 U²-Netp 그대로 |
| 하늘 | 깊이 모델의 하늘(MoGe-2의 무효 영역, Depth Anything의 0에 가까운 곳) + 위쪽에 닿은 영역 + 색 검사, 나무 경계는 ViTMatte | Florence-2의 "sky" 상자 → SAM 2.1 | 모델을 더 받지 않음. 품질은 실제 사진으로 재야 함. 허용되는 라이선스의 ADE20K 분할 ONNX는 없음(SegFormer는 NVIDIA 비상업, EoMT·Mask2Former는 ONNX 없음) |
| 깊이·면의 방향 | **MoGe-2**(한 번에 깊이, 미터 크기, 법선, 하늘 마스크; 아무 비율) | DA3MONO-LARGE(Apache-2.0, 깊이만, 정사각형) / 가장 작게 Depth Anything V2 Small(Apache-2.0, 49.6 MB) | MIT(GitHub, HF 카드). ViT-L 1.32 GB(desktop) · ViT-B 419 MB · ViT-S 141 MB(웹), 모두 fp32(작성자의 ONNX). 경계 F1이 DA V2보다 높음(Sintel 17.9 대 13.9). 후처리(`recover_focal_shift`)는 TypeScript로 옮김. **DA3-LARGE-1.1은 HF 카드가 Apache지만 GitHub 표가 CC BY-NC라 막음** |
| 장면 글(선택) | Florence-2-base-ft(위의 글로 찾기와 같은 파일) | Qwen3.5-2B/4B(ONNX) | MIT / Apache-2.0(ONNX 저장소는 라이선스 칸이 비어 원본을 따름). Claude가 그림을 볼 수 있으므로 꼭 필요하지는 않음: 토큰을 아낄 때만 |

**한 OS에만 있는 모델은 쓰지 않습니다.** Apple Vision이나 Windows ML의 내장 모델은 받을 것이 없고 빠르지만, 그 OS에서만 돌고 다른 모델과 점·마스크가 다릅니다. 같은 문서가 Mac에서 만든 얼굴과 Windows·웹에서 다시 계산한 얼굴이 달라지므로 쓰지 않습니다. 모든 모델은 한 파일(이해·변환은 ONNX, 생성은 GGUF, 얼굴·자세는 MediaPipe)을 모든 플랫폼이 같이 씁니다.

### 변환

| 일 | 먼저 | 대신 | 라이선스(확인)·크기·속도 |
| --- | --- | --- | --- |
| 지우기(글 없음) | LaMa(big-lama) | MI-GAN 512(웹·낮은 메모리) | Apache-2.0(`smartywu/big-lama`, ONNX `Carve/LaMa-ONNX`도) 51M, fp32 208 MB(int8 가중치 `opencv/inpainting_lama` 92.6 MB), 입력이 512 고정이라 미리보기와 원본이 같은 채움. 큰 구멍은 LaMa 결과에서 PatchMatch를 시작해 원본 해상도 질감 / MIT(`LICENSE-WEIGHTS`도, 공식 ONNX 파이프라인 v2 28 MB: 자르기·512·합치기가 그래프 안, 마스크는 255 = 남김). 받을 것 없는 PatchMatch는 그대로 둠 |
| 키우기(×2·×4) | Real-ESRGAN x2plus·x4plus(WebGPU, float16) | realesr-general-x4v3(모든 기기, 4.9 MB) | BSD-3-Clause(GitHub LICENSE, 커밋 고정). 릴리스 가중치를 1:1로 옮긴 동적 크기 ONNX(`skillsafe-ai/realesrgan-x2plus`·`-x4plus`·`realesr-general-x4v3`, 변환 레시피와 PyTorch 대비 검증이 카드에 있음) 33.8 MB씩(fp16), 4.9 MB(fp32). `SceneWorks`(fp32 67 MB씩)·`qualcomm`(128 고정, 자체 라이선스)은 쓰지 않음. 노이즈·JPEG도 같이 지움. 타일 128–256, 겹침 16 px. 2026-10-09 실제 사진 비교: general은 더 평평하고 GAN 무늬가 생기며, x2plus가 피부 질감을 가장 잘 지킴(x4plus를 반으로 줄인 것보다 나음). Swin2SR은 내림 |
| 노이즈·JPEG 블록 | SCUNet `color_real_psnr`(실제 카메라 노이즈·JPEG를 하나로) | DRUNet(MIT, σ 입력으로 세기 조절) / FBCNN(Apache-2.0, JPEG 품질 입력) | Apache-2.0, fp32 77 MB · fp16 37.7 MB. 64의 배수로 채우고 512 타일. SIDD로 배운 모델은 다른 카메라에 약해 먼저 쓰지 않음 |
| 흔들림 | NAFNet-GoPro width64 | REDS 변형(흔들림 + JPEG) | MIT, 275 MB(웹은 fp16이나 width32 약 34 MB를 우리가 만듦) |
| 흑백 → 색 | DDColor-tiny | DDColor-large(우리가 fp16 변환, 약 456 MB) | Apache-2.0, fp16 135 MB. 512에서 색(ab)만 만들고 원본 크기의 밝기(L)에 붙임. `ddcolor_artistic`은 "private data"라 쓰지 않음 |
| 얼굴 복원 | RestoreFormer++ | RestoreFormer v1 | Apache-2.0. 이제 HF에 ONNX가 있음(fp16 가중치 147.5 MB, int8 74 MB). Face Landmarker의 5점으로 FFHQ 틀에 맞춰 512로 복원하고 되돌려 붙임. GFPGAN은 자기 LICENSE에 비상업 부품(StyleGAN2, DFDNet)이 있어 쓰지 않음 |

### 생성 (지움, 2026-10-23)

| 일 | 먼저 | 대신 | 라이선스(확인)·크기·속도 |
| --- | --- | --- | --- |
| 생성 채우기·넓히기·배경·글로 고치기("해 질 녘으로") | **FLUX.2 klein 4B** (2026-01) | — | Apache-2.0: 가중치, 함께 든 글 인코더(Qwen3-4B), VAE, GGUF(`leejet/FLUX.2-klein-4B-GGUF`) 모두. 모델 하나가 채우기·넓히기·글로 고치기·여러 그림 참고를 다 함. 4-bit 약 4 GB, 4단계. 512² 약 9초, 1024² 30–40초(M1 Max; 다른 GPU는 잼). **함정**: stable-diffusion.cpp 안내서는 VAE를 FLUX.2-dev(잠긴 비상업 저장소)에서 받으라고 함. VAE 자체는 BFL README가 Apache-2.0이라 밝히므로, 잠기지 않은 BFL의 `FLUX.2-small-decoder`(249.5 MB, 디코더가 1.4배 빠름) 또는 바이트가 같은 Comfy-Org 사본을 받음. 파일: diffusion Q4_0 2.46 GB(Q8_0 4.30 GB), 글 인코더 Qwen3-4B Q4_K_M 2.50 GB. stable-diffusion.cpp `master-945-a1ded76` 고정. 마스크 채우기는 일반 `--mask` 길(학습된 인페인트 모델이 아니라 품질은 재야 함), 이어지는 무늬는 `--circular` |
| 붙인 물체의 빛 맞추기 | PCT-Net ViT(MPL-2.0, 19 MB, ONNX는 우리가 만듦: 256에서 픽셀마다 색 변환을 얻고 원본 크기에 셰이더로) | klein 4B에 배경을 참고로 / 받을 것 없는 Reinhard 색 맞추기 | iHarmony4 원본 해상도 PSNR 39.28(Harmonizer 37.23, CC BY-NC-SA라 못 씀) |
| 더 좋은 품질(메모리 32 GB·VRAM 16 GB 이상) | Qwen-Image-Edit-2511 | — | Apache-2.0(글 인코더 Qwen2.5-VL-7B도). 20B + 7B, Q4로도 약 18 GB, 장당 수 분. 고급 선택지로만 |
| 키우기(생성형, 큰 기기) | SeedVR2-3B | — | Apache-2.0. 약 6 GB 이상 |

SDXL Inpainting + Lightning/LCM(OpenRAIL++-M)도 상업 가능하지만 사용 제한을 우리 약관에 넣어 사용자에게 지워야 합니다. klein 4B가 Apache라 넣지 않습니다.

### 라이선스 확인 (2026-10-08, 원문)

**고지만 하면 되는 것**(Apache-2.0, MIT, BSD-3-Clause): 위 표의 이해·변환·생성 모델 전부와 런타임(ONNX Runtime MIT, MediaPipe Apache-2.0, stable-diffusion.cpp·ggml MIT). 생성한 그림에 권리를 주장하는 라이선스는 없어서 사용자가 결과를 팔아도 됩니다.

**조건이 붙는 것**

| 무엇 | 조건 |
| --- | --- |
| SAM 3/3.1, DINOv3 (SAM License·DINOv3 License) | 상업 가능. 대신 사용자에게 전할 때 계약서를 같이 줌, 금지 용도(무기·군사·핵·첩보 등)를 약관으로 전함, 무역 제재 대상에게 주지 않음, Meta를 상대로 IP 소송하면 끝남, Meta가 언제든 바꿀 수 있음(릴리스마다 다시 봄). 공식 저장소가 잠겨 있어(gated) 앱이 바로 받지 못함 → 우리가 계약서와 함께 올려야 함. 그래서 지금은 쓰지 않음 |
| PCT-Net (MPL-2.0) | 고친 파일은 MPL로 공개. 그대로 쓰면 고지만 |
| ONNX Runtime의 Windows 파일 | onnxruntime-node가 `DirectML.dll`을 함께 싣고 Microsoft DirectML 조건(Windows 앱에 넣어 배포 가능)을 따름. `dxcompiler.dll`·`dxil.dll`은 라이선스 미확인. CUDA·cuDNN은 싣지 않음(설치할 때 받는 선택, NVIDIA 조건을 따로 봄) |
| 가중치 라이선스가 따로 적히지 않은 것 | SCUNet, NAFNet, HAT, RestoreFormer++, RTMW: 저장소의 라이선스를 따른다고 보고 고지에 그렇게 적음. 라이선스가 적힌 저장소(`smartywu/big-lama`, `caidas`, `piddnad`)를 먼저 씀 |
| `onnx-community` 저장소의 빈 라이선스 칸 | sam2.1·owlv2·Qwen3.5 ONNX: 원본의 라이선스를 기록하고 커밋 고정 |

**쓰지 않음**

- 원문으로 확인: Depth Anything V2 Base·Large·Giant, Depth Anything 3 Large(-1.1)·Giant·Nested(CC BY-NC 4.0; DA3MONO-LARGE·DA3METRIC-LARGE는 Apache-2.0), `onnx-community/depth-anything-v3-large`(어느 체크포인트인지 밝히지 않음), FLUX.2 klein 9B·FLUX.2-dev와 그 VAE(비상업), Qwen-Image-2.1(Qwen Research License, 비상업), GFPGAN(비상업 부품).
- 조사에서 비상업이나 맞지 않는 조건으로 나온 것: Mage-Flow-Edit(MIT지만 공식 저장소가 내려갔고 "연구 목적만"), MAT(CC BY-NC), FcF(NVIDIA 소스 라이선스), CodeFormer·DifFace(S-Lab), PromptIR·MPRNet·MIRNet-v2(Academic Public License), 4x-UltraSharp(CC BY-NC-SA), OpenModelDB의 CC-BY 모델, Potrace(GPL), imagetracerjs(Unlicense, 허용 목록 밖), StarVector(OpenRAIL 기반), OmniSVG 3B·4B(Qwen 연구 라이선스 기반), ZIM(CC BY-NC), MatAnyone(S-Lab), RMBG-1.4, RMBG-2.0(CC BY-NC), InsightFace 가중치, Sapiens v1, NVIDIA SegFormer 가중치, YOLO-World(GPL)·YOLOE/Ultralytics(AGPL), CodeFormer, Harmonizer, IC-Light v2, FLUX.1-dev·Fill-dev·Kontext-dev, SANA, SD 3.5(매출 기준).
- 법무가 정할 것: Sapiens2(생체 처리·딥페이크 금지 조항이 몸 다듬기에 걸리는지), Apple Depth Pro, Moondream 3(BSL), 학습 데이터의 회색 지대(DIS5K, Objects365, ADE20K, FFHQ 등. 쓰기로 한 모델의 카드는 이것을 조건으로 두지 않음).

**우리가 지킬 것**

1. **"모델과 라이선스" 목록**(웹과 desktop 모두): 모델마다 이름, 받는 저장소와 커밋, 라이선스 전문, 저작권 줄, NOTICE, 우리가 바꿨으면 그 표시(양자화·변환 등, Apache §4b). 앱이 Hugging Face에서 바로 받아도 보여 주고, 우리가 올리면 필수입니다. 우리가 올리는 파일 옆에는 LICENSE·NOTICE를 같이 둡니다.
2. **desktop 묶음**: ONNX Runtime의 LICENSE와 ThirdPartyNotices, MediaPipe의 LICENSE, stable-diffusion.cpp·ggml의 MIT를 싣습니다.
3. **테스트로 막습니다**: 카탈로그의 모델마다 `license`와 받는 저장소·커밋을 적고, Vitest가 허용 목록(Apache-2.0, MIT, BSD-3-Clause, MPL-2.0)에 없는 라이선스나 막은 체크포인트(위 "쓰지 않음")를 넣으면 실패합니다. 같은 이름에 비상업 크기가 있는 모델(Depth Anything)은 체크포인트 이름까지 봅니다.
4. **생성의 안전**: Apache라 법적 의무는 아니지만 BFL이 권하는 대로 생성 결과에 성인물·아동 학대물 필터를 두고, 만든 그림에 출처 표시(C2PA)를 넣습니다.

### 기능 → 모델 → 엔진에 들어가는 자리 (2026-10-08, 사용자: "포토샵·일러스트레이터 기능에서 쓸 수 있게, 그 기준으로")

모델은 따로 쓰는 장난감이 아니라 포토샵·일러스트레이터의 기능을 돌립니다. 아래 표는 기능에서 시작해 어떤 모델이 필요한지(모델이 필요 없으면 그렇다고), 그 결과가 엔진의 어디(레이어, 마스크, 영역 모양, 편집, flow)에 들어가는지입니다. 카탈로그의 항목(`MODEL_ITEMS`)은 이 표의 "항목"이고, 항목의 `features`가 이 표의 기능 이름입니다. 파일마다 고정 URL·크기·sha256은 조사 노트에 있고(모두 받아서 HF LFS oid와 같은지 확인, 실행은 하지 않음), 카탈로그에 넣을 때 다시 봅니다.

**포토샵: 고르기**

| 기능 | 항목 | 모델 | 엔진에 들어가는 자리 |
| --- | --- | --- | --- |
| Select Subject, 배경 지우기 | cutout | BiRefNet_lite | 지금의 `subject`·`background` 마스크와 `subject` 영역. 레이어의 값에 모델 id: 예전 문서는 U²-Netp 그대로, 새 레이어는 BiRefNet. 마스크는 에셋 |
| Object Selection(클릭·상자·올가미) | objects | SAM 2.1 small + 상자 안 BiRefNet_lite | 새 영역 모양 `object { points, box, upTo }`(add·subtract·intersect는 지금처럼). 256² 마스크를 상자로 키우고 경계를 BiRefNet으로 |
| Object Selection(말: "빨간 차") | objects + words | Florence-2-base-ft → SAM 2.1 → BiRefNet | 대상 문법의 `"…"`. 장면이 후보 상자와 이름을 갖고, 에이전트가 "왼쪽/오른쪽"을 고름 |
| Select Sky, Sky Replacement | depth | MoGe-2(무효 영역) + 색 검사, 경계는 ViTMatte | 대상 `sky`(장면 마스크). 새 하늘은 하늘 마스크의 이미지 레이어 + 앞쪽 색 맞춤 LUT, 또는 생성 채우기 |
| Select and Mask / Refine Edge(머리카락, 베일) | matting | ViTMatte-B(D646) | 아무 거친 마스크(피사체·물체·하늘·브러시) → 침식·팽창으로 trimap → 알파. `pixels` 마스크 에셋. "Decontaminate colors"는 모델 없이(pymatting의 다단계 전경 추정, MIT) |
| Focus Area | — | 모델 없음: 여러 크기의 선명도(라플라시안) + guided filter | 새 영역 모양 `focus { threshold }`, 워커가 `color`처럼 그림 |
| Select People, 사람마다 | faces + parts | 얼굴 상자 + MediaPipe Selfie Multiclass(사람마다 자른 것), 몸 전체는 Florence "person" → SAM | 대상 `person:N` |

**포토샵: 사람**

| 기능 | 항목 | 모델 | 엔진에 들어가는 자리 |
| --- | --- | --- | --- |
| Face-Aware Liquify | faces | MediaPipe Face Landmarker + BlazeFace full-range(타일) | 지금의 `face` 레이어(만든 것). 작은 얼굴은 검출기 → 3배 상자 → 메시. 옆얼굴(60° 넘음)은 자세 행렬로 보이는 쪽 손잡이만 |
| Smart Portrait의 부분(피부·눈썹·눈·입술·이·머리카락) | faces + parts | Selfie Multiclass(256, 원하면 512) + Hair Segmenter + 랜드마크 다각형 | 대상 `face:1.skin`·`.lips`·`.eyes`·`.brows`·`.teeth`·`hair`. 허용되는 얼굴 분할 모델은 없음(모두 CelebAMask-HQ·LaPa·HELEN). 귀·안경·목은 없음 |
| Skin Smoothing | faces + parts | 모델 없음: 피부 마스크 + 주파수 분리(guided filter), 질감 비율이 슬라이더 | 새 `skin` pixel 레이어, `face` 레이어의 점을 씀. 잡티는 `heal` |
| 머리 색 | parts + matting | Hair Segmenter → ViTMatte | 조정 레이어의 `hair` 마스크 |
| 얼굴 복원(Super Zoom의 얼굴, 오래된 사진) | restore-faces | RestoreFormer++ | 얼굴마다 정렬 → 복원 → 되돌려 붙이는 pixel 레이어 |
| 고르기 도움(culling) | faces | Face Landmarker의 blink + 눈 비율(EAR) + squint(셋을 함께, 한 장의 점수만 믿지 않음), 자세 행렬, 홍채 점, `mouthSmile*`; 흐림은 눈 부분 라플라시안 분산 | 레이어가 아니라 측정. 만든 것(2026-10-21): 얼굴 점의 눈 비율과 눈 둘레 가장자리의 흐림(`edgeBlur`), `doc`의 `cullPhotos`, MCP `cull`. blink 점수·자세·미소는 아직 |

**포토샵: 지우기·키우기·복원**

| 기능 | 항목 | 모델 | 엔진에 들어가는 자리 |
| --- | --- | --- | --- |
| Remove Tool, Content-Aware Fill(사람·물체·전선) | erase | Big-LaMa(웹·낮은 메모리는 MI-GAN), 받을 것 없는 PatchMatch | 지금의 `inpaint` 리터치 레이어에 방식 선택(모델·PatchMatch). 마스크 둘레를 잘라 512로 `context.infer`, 마스크 안에만 붙임. 영역은 레이어의 마스크라 선택·브러시·SAM 무엇이든 |
| 큰 잡티 Spot Healing | erase | LaMa의 채움 + 우리 막(membrane) | `heal` 스팟: 작은 것은 지금처럼, 큰 획은 LaMa로 채운 것을 원본으로 |
| Super Resolution / Super Zoom ×2·×4 | upscale | Real-ESRGAN x2plus·x4plus(WebGPU), realesr-general-x4v3(그 밖) | `upscale` geometry 레이어(만든 것, 타일로 모델; `resize`와 따로). 얼굴 켜면 얼굴마다 RestoreFormer++(아직) |
| Raw Details | enlarge | RealPLKSR ×2 → ½ | `denoise` 레이어의 "detail" |
| AI Denoise, JPEG Artifacts Removal | clean | SCUNet real_psnr(FBCNN은 JPEG 품질 입력) | 새 `denoise` pixel 레이어(노이즈·JPEG 방식), 불투명도가 세기, 마스크·블렌드는 저절로. 크기에 따라 결과가 달라 원본 크기로 셈하고 줄여 보임 |
| Shake Reduction | deblur | NAFNet-GoPro | 새 `deblur` pixel 레이어, 타일 |
| Photo Restoration(긁힘·오래된 사진) | restore | 긁힘 검출(Microsoft "Bringing Old Photos Back to Life", MIT) → PatchMatch·LaMa → SCUNet → RestoreFormer++ → DDColor | **레시피**: 검출 결과가 `inpaint` 레이어의 픽셀 마스크, 그 위에 denoise·얼굴·색 레이어. 그 프로젝트의 얼굴 단계(dlib, 비상업 iBUG)는 쓰지 않음 |
| Colorize | colorize | DDColor-tiny | `colorize` pixel 레이어(만든 것, 2026-10-21) |
| Harmonization | harmonize | PCT-Net ViT(ONNX는 우리가), 없으면 Reinhard | 판 위의 pixel 레이어가 `context.under`로 배경을 읽고 판 내용에 픽셀마다 색 변환. 모델 없는 Reinhard(Oklab)로 `harmonize` 레이어를 만듦(2026-10-21); 모델은 아직 |
| Match Color | — | 모델 없음(Reinhard·히스토그램) | `prop.photos`로 참고 사진을 받는 pixel 레이어 |
| Style Transfer | style | MicroAST(MIT, 1.9 MB, ONNX는 우리가) | 새 `stylize` 레이어, 스타일은 사진·에셋. 우리가 주는 스타일 그림은 공공 영역만 |
| Auto Tone·Auto Color·화이트 밸런스 | — | 모델 없음(백분위 레벨, 포토샵의 "어두운 곳·밝은 곳 찾기", shades-of-gray) | 레이어가 아니라 `doc`의 편집: 사진을 재고 `levels`·`curve`·`adjust` 단계에 값을 써서 사람이 고칠 수 있게. 배운 모델은 모두 MIT-Adobe FiveK(상업적 이용 금지)로 배움 |

**포토샵: 깊이·생성**

| 기능 | 항목 | 모델 | 엔진에 들어가는 자리 |
| --- | --- | --- | --- |
| Lens Blur, Depth Blur | depth + cutout | MoGe-2 깊이 + BiRefNet 매트 | 새 `lens-blur` pixel 레이어(초점은 대상: 점이나 `subject`, 양은 짧은 변의 %, 조리개 날, 밝은 점 키우기). 깊이는 장면에 캐시하고 16비트 에셋으로 저장. 원본 크기로 guided filter 업샘플, 매트로 앞뒤를 나눠 흐려 후광 없음 |
| Lighting Effects, 다시 비추기 | depth | MoGe-2 법선(정해진 계산: Lambert·Blinn-Phong) / klein 4B(생성) | 새 `relight` pixel 레이어(빛 방향·색·세기·주변광). 생성 쪽은 `generateFlow`. 허용되는 전용 모델 없음(IC-Light v1은 SD1.5 OpenRAIL, v2 비공개, LBM CC BY-NC) |
| ~~Generative Fill~~ 지움(2026-10-23) | generate | FLUX.2 klein 4B(stable-diffusion.cpp) | `generativeFillFlow`(2026-10-22): 창의 포트 `generate({ under, mask, box, prompt, seed, count })` → 변형마다 에셋 → 영역 선택의 마스크를 단 `generated` 레이어(변형을 모두 지님), Undo 하나 |
| ~~Generative Expand~~ 지움(2026-10-23) | generate | klein 4B | 캔버스 크기 단계 + 늘어난 테두리에 Generative Fill, 편집 하나 |
| 배경 바꾸기 | cutout + generate | BiRefNet + klein 4B | 지우기는 지금의 `background` 마스크, 바꾸기는 피사체를 참고로 배경 생성 → 피사체 판을 위에 |
| 참고 그림으로 생성, Landscape Mixer | generate | klein 4B(여러 그림 참고, 글로 고치기) | 다른 열린 사진을 `prop.photos`로 참고, 결과는 Strength(불투명도)가 있는 생성 레이어 |
| 성인물 등 걸러내기 | safety | Freepik nsfw_image_detector(MIT, ONNX는 우리가) / AdamCodd ViT(Apache-2.0, ONNX 있음, 생성 그림에 약함) | 생성 결과마다. 열린 아동 학대물 분류기는 없음: klein의 안전 학습 + 이 필터 + 글 필터 |

**일러스트레이터**

| 기능 | 항목 | 모델 | 엔진에 들어가는 자리 |
| --- | --- | --- | --- |
| Image Trace | trace | **2026-12-29부터 우리 셈**([design.md](features/design.md)의 이미지 추적). 그 전에는 VTracer 1.0.0-alpha.4(WASM 668 KB, MIT; 비교에서 학습된 벡터화 모델들보다 충실도 높음) | `traceFlow`: 워커가 VTracer → `readSvg` → 색마다 경로 하나(`evenodd`)로 합쳐 `importSvgLayers`(400개 한도 때문에 합침), Undo 하나. 프리셋 logo(2–8색, cutout, simplify)·sketch(bw, adaptive)·photo(watershed 16–32색). 같은 포트로 영역 → 작업 경로(Make Work Path). npm 글루는 Node용이라 웹용으로 다시 빌드해 고정 |
| Text to Vector | — | Claude가 SVG를 씀 → `open_image` → `importSvgLayers`(지금 됨). desktop에서 AI 없이는 klein 4B → BiRefNet → VTracer | 앞쪽은 받을 것 없음, 뒤쪽은 `generateFlow` 다음 `traceFlow`. 학습된 SVG 생성 모델(StarVector, OmniSVG, LLM4SVG …)은 라이선스나 기기 실행에서 모두 떨어짐 |
| Retype(글꼴 찾기), 사진 속 글자 | ocr + fonts | PP-OCRv6 small 검출 9.9 MB + 인식 21.2 MB(한글은 v6 사전에 없어 korean_PP-OCRv5_mobile_rec 13.4 MB), Storia font-classify(MIT, 64 MB, Google Fonts 약 1,681 패밀리) | `retypeFlow`: OCR 상자·글 → 줄마다 글꼴 후보 20개 → 우리 `planText`·`outlineText`로 그려 맞춰 보기(크기·굵기·자간) → `layer:text`(`g:<family>`) + 원래 글자 밑은 `contentAwareFill`, Undo 하나. 먼저 `GOOGLE_FONTS`(지금 약 33개)를 Google Fonts 메타데이터에서 굵기까지 만들어야 함. 공식 PaddleOCR JS는 고정 안 된 URL과 BSL-1.0 `clipper-lib`라 우리 파이프라인(약 300줄)을 씀 |
| Generative Recolor | — | 모델 없음: Claude가 팔레트를 고르고 OKLab에서 대응 | 순수 `recolor` 편집: 스키마의 `prop.color`·`prop.stops`(스타일 색까지)를 다 걸어 OKLab 군집 → 밝기 순서로 새 팔레트 → `check` 대비. 그림 레이어는 `lutFromFunction`의 팔레트 LUT 레이어 |
| Pencil, Blob Brush, 모양 알아보기 | — | 모델 없음: paper.js `simplify`(이미 CDN), perfect-freehand 1.2.3(MIT), 우리 기하 맞춤(`core/shape-fit.ts`) | Pencil → `layer:path`. Blob Brush → 윤곽 → `combinePaths`로 같은 색과 합침. 맞춤은 닫힘·모서리·최소 제곱 타원(Fitzgibbon)으로 `layer:shape`, 아니면 단순화한 경로 |
| ~~Generative Shape Fill~~ 지움(2026-10-23) | generate | klein 4B(+ BiRefNet으로 투명) | 도형 상자 비율로 생성해 Pixels, 경로에 클립(`clip`) |
| Text to Pattern | generate | klein 4B + `--circular` | 이어지는 타일을 에셋으로. 엔진에 무늬 채우기가 없어 `fillStyle: 'pattern'`(에셋 id, 크기)을 더해야 함 |
| AI Mockup(물건 사진에 그림 붙이기) | objects + depth | SAM 2.1(면 클릭) + MoGe-2 점·법선 | 면의 3D 점을 평면에 맞추면 `distortStep`의 `corners`, 굽은 면이면 `warpStep`의 `WarpMesh`(8×8까지). 음영은 면 밝기의 high-pass를 곱하기 레이어로 그림에 클립 |

**모델 하나가 여러 기능을**: LaMa(Remove, Content-Aware Fill, 큰 Spot Healing, 넓은 긁힘), SCUNet(Denoise, JPEG, 복원의 입자), Real-ESRGAN(Super Zoom이 노이즈·JPEG도 지움), RestoreFormer++(Super Zoom의 얼굴, 복원), MoGe-2(Lens Blur, 하늘, 다시 비추기, Mockup), SAM 2.1(Object Selection, 사람, Mockup의 면), klein 4B(채우기, 넓히기, 배경, Shape Fill, 무늬, Text to Vector), Florence-2(말로 고르기, 장면 목록, 글자 위치).

**정할 것**

1. **학습 데이터**(정함, 사용자 2026-10-08: 업계처럼 모델의 라이선스를 기준으로 쓰고, 엄격하게 하려면 그때 말함): 모델 카드는 조건으로 두지 않지만 데이터의 약관이 배운 모델까지 막는 것이 있습니다: DIS5K("복사·가공 뒤에도 상업적 이용 금지"; BiRefNet, BEN2), CelebAMask-HQ("파생 데이터"; 얼굴 분할), Adobe Composition-1k(ViTMatte의 Comp-1k 변형), DIV2K("학술 연구만"; SCUNet, FBCNN, Real-ESRGAN), FFHQ(CC BY-NC-SA; RestoreFormer++), MIT-Adobe FiveK(자동 보정 모델 전부, PCT-Net의 일부 데이터), WIDER FACE(CC BY-NC-ND; YuNet), Places(LaMa, MI-GAN; 약관 미확인). 지금은 얼굴 분할에만 엄격하게 적용했습니다. 엄격하게 하면 남는 것은 만든 곳의 자기 데이터로 배운 모델(SAM 2.1, Florence-2 base(-ft 아님), MediaPipe, Depth Anything V2 Small, 아마 MoGe-2)뿐입니다.
2. **깊이 모델의 크기**(정함, 사용자 2026-10-08: ViT-B 하나): "어디서나 같은 모델"이면 MoGe-2 ViT-B(419 MB) 하나, 웹 ViT-S(141 MB)와 desktop ViT-L(1.32 GB)을 다른 id로 두면 같은 문서의 깊이가 기기마다 다름.
3. **우리가 다시 올리기**: ONNX의 대부분이 내려받기 0인 개인 저장소입니다(SceneWorks, Heliosoph, Saimon8420, edgetools, colpona, deepghs, jiabins0303 …). 출시 전에 원본 가중치에서 다시 변환해(저장소마다 변환 스크립트가 있음) 같은 출력인지 보고, 우리 HF 조직에 LICENSE·NOTICE와 함께 고정해 올립니다. 그 전에는 커밋·sha256으로 고정합니다.

### 실행 방식: 모델은 하나, 실행기는 플랫폼마다

모델 파일의 형식은 셋뿐입니다(ONNX, MediaPipe, GGUF). 실행기는 `RenderContext.infer` 뒤에서 플랫폼마다 갈리고, 같은 모델 파일을 그 기기의 가속으로 돌립니다.

| | 웹(브라우저) | desktop macOS | desktop Windows | desktop Linux |
| --- | --- | --- | --- | --- |
| 이해·변환(ONNX) | onnxruntime-web: WebGPU, 없으면 WASM(지금의 `cutout`) | onnxruntime-node(`utilityProcess`), CoreML EP | 같은 실행기, DirectML EP | 같은 실행기, CUDA EP(사용자가 CUDA를 받았으면), 없으면 CPU |
| 얼굴·자세(MediaPipe) | tasks-vision WASM·WebGL | 창(렌더러)에서 웹과 같게 | 같게 | 같게 |
| 생성(GGUF) | 없음(desktop을 권함) | stable-diffusion.cpp, Metal | stable-diffusion.cpp, Vulkan 또는 CUDA | Vulkan 또는 CUDA(CPU는 권하지 않음) |
| 모델 파일 | Cache API(작은 것만) | 데이터 폴더 | 데이터 폴더 | 데이터 폴더 |

- stable-diffusion.cpp(MIT, C++)는 한 소스로 Metal·Vulkan·CUDA·CPU를 빌드하므로, OS마다 그 백엔드로 빌드한 바이너리를 앱에 싣습니다. Python은 싣지 않습니다(mflux는 Python이고 Mac 전용이라 쓰지 않음).
- 실행기가 다르면 GPU의 부동소수점 때문에 숫자가 아주 조금 다릅니다. 카탈로그의 모델마다 테스트 벡터(작은 그림 몇 장, 기대 출력, 허용 오차)를 두고, 플랫폼의 계약 테스트처럼 모든 실행기가 통과합니다. 변형(얼굴 다듬기)은 점이 1–2 px 달라도 눈에 띄지 않게 매끈하게 만듭니다.
- 가속기가 받지 못하는 연산은 CPU로 떨어집니다(CoreML·DirectML 모두. LaMa의 Carve ONNX에는 DFT 연산이 없어(FFT를 MatMul·Sin/Cos로 씀) 그 걱정은 없지만, Einsum은 CoreML에서 갈라질 수 있음). 모델과 플랫폼마다 재고, 너무 느린 조합은 카탈로그에 적어 그 기기에서 미리 "느립니다"라고 말합니다.

**기기가 할 수 있는 것은 플랫폼이 말합니다.** `ModelStore`의 `device()`가 메모리, GPU와 그 메모리(VRAM 또는 통합 메모리), 쓸 수 있는 가속을 돌려주고, 카탈로그에 모델마다 적힌 요구와 맞춰 봅니다.

| 기기 | 되는 것 |
| --- | --- |
| 폰·약한 노트북의 브라우저, 메모리 8 GB | 이해(얼굴·자세·누끼·작은 분할, 글로 찾기)와 작은 변환(MI-GAN). 무거운 모델은 한 번에 하나 |
| 메모리 16 GB, 또는 VRAM 8 GB 이상 GPU | 위 + LaMa, 키우기, 생성 klein 4B 4-bit(1024 px) |
| 메모리 32 GB, 또는 VRAM 16 GB 이상 | 위 + Qwen-Image-Edit |

가중치는 앱에 넣지 않고 Hugging Face에서 커밋을 고정해 처음 쓸 때 받습니다.

## 3. 구조

### 모델 카탈로그와 실행

- **카탈로그**: 엔진의 `packages/engine/src/models/catalog.ts`(`MODELS`)에 모델 하나씩 둡니다. 파일마다 고정 URL(버전·커밋이 들어간 주소), sha256, 크기, 그리고 라이선스(`MODEL_LICENSES`: Apache-2.0·MIT·BSD-3-Clause·MPL-2.0만)와 그 출처. `packages/engine/test/models`가 모든 항목을 이 규칙과 쓰지 않는 체크포인트 목록으로 검사합니다. 받기는 `modelFile`(`models/fetch.ts`): 기기에 있으면 읽고, 없으면 받아서 해시를 확인한 뒤 둡니다(두는 곳은 부르는 쪽이 줌). 모델이 많아져 앞뒤 처리가 생기면 그때 `models/<id>.ts`로 나눕니다.
- **실행은 포트로**: 레이어의 렌더러는 모델을 직접 불러오지 않고 `RenderContext.infer(modelId, inputs)`를 부릅니다. 무엇이 실행하는지는 배포판이 정합니다(의존 역전).
  - 웹: 지금 `cutout`의 방식(onnxruntime-web, jsDelivr, Cache API)을 이 포트 뒤로 옮깁니다. WebGPU가 있으면 씁니다. 작은 모델만 허락합니다.
  - desktop(macOS, Windows, Linux 모두): 렌더 워커 → (MessagePort) → Electron `utilityProcess`. 이 프로세스가 onnxruntime-node로 이해·변환 모델을 그 OS의 가속(§2 "실행 방식"의 표)으로 돌리고, 생성은 그 OS용으로 빌드한 stable-diffusion.cpp에 넘깁니다. 창도 워커도 막히지 않고, 죽어도 다시 띄웁니다.
  - 어느 모델을 쓰는지는 레이어의 값(`model`)이고 플랫폼이 바꾸지 않습니다. 더 좋은 모델로 옮길 때(누끼: U²-Netp → BiRefNet)는 새 레이어부터 새 모델이고, 예전 문서는 예전 모델 그대로입니다. 기본 모델은 기기와 상관없이 하나입니다(글로 찾기도 모든 기기에서 Grounding DINO + SAM 2.1).
- **모델 받기**: 새 플랫폼 인터페이스를 만들지 않고 있는 `FileStore`(플랫폼마다 구현과 계약 테스트가 이미 있음: 웹 OPFS, desktop 데이터 폴더, 메모리) 아래 `models/<id>/<sha 앞 16자>/<파일>`에 둡니다. 에디터의 `shared/models`(`modelBytes`: 한 모델은 한 번만 받음, 진행은 `useModelDownloads`; `modelsOnDevice`, `removeModel`)가 부릅니다. 둘 수 없으면(사생활 창) 이번만 메모리로 씁니다. 받는 곳은 그 모델의 공식 고정 주소(Hugging Face 커밋, MediaPipe는 Google의 버전 경로 `storage.googleapis.com/mediapipe-models/…/float16/1/`)이고 desktop CSP의 `connect-src`에 그 경로만 더합니다. Vercel은 아무것도 서빙하지 않습니다.
- **테스트**: 실제 모델은 받지 않습니다. 테스트용 포트(`infer`)가 정해진 랜드마크·마스크를 돌려주고, E2E는 지금의 `stubCutoutModel`처럼 대역을 씁니다.

### 장면(scene): 이해 결과를 한곳에

사진마다 "무엇이 어디에 있는지"를 한 번 분석해 캐시합니다. 입력은 "그 단계까지의 그림"(`upTo`, 영역 선택의 피사체와 같은 규칙)이고, 키는 그 그림과 모델 버전입니다.

- 처음에는 싼 것만 합니다: 얼굴 찾기와 랜드마크, 사람 마스크. 그 밖(하늘·머리카락 같은 영역, 글로 찾는 물체, 깊이)은 누가 처음 물을 때 합니다.
- 문서의 값에는 **대상**만 남습니다: 종류(`face`, `person`, `sky`, `hair`, `skin`, `object`)와 고를 때의 앵커 점(0–1). 다시 분석하면 앵커에 가장 가까운 것을 고릅니다. 그래서 사진이 조금 바뀌어도(크롭 전 단계를 고쳐도) 같은 얼굴을 가리킵니다.
- **마지막 분석 결과는 문서와 같이 저장합니다**(점은 작은 JSON, 마스크는 에셋; 입력 그림·모델 버전이 키). 기록과 프로젝트 파일에 들어가므로, 다른 플랫폼에서 열어도 모델을 돌리지 않고 같은 결과가 보입니다. Mac에서 만든 프로젝트를 웹이나 Windows에서 열어도, 그 기기에 모델이 없어도 같습니다. 그 레이어 아래가 바뀌어 다시 분석해야 할 때만 모델이 필요하고, 그 기기에서 못 돌리면 이전 결과를 두고 말합니다.
- 모델 버전을 올리면 결과가 조금 달라질 수 있습니다. 카탈로그 id에 버전을 넣고, 버전을 바꿀 때는 예전 문서가 예전 모델을 계속 쓸지, 새 모델로 갈지(migration)를 정합니다.

### 대상 문법: 이름 하나로 어디든

사람의 화면, MCP, 마스크, 영역 선택이 같은 대상 문법을 씁니다. 해석은 `doc`(문자열 → 대상)와 창의 포트(대상 → 마스크·점) 두 단계이고, 하나의 flow(`targetFlow`)를 에디터와 MCP가 같이 씁니다.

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
- 몸(`body`: 다리 길이, 허리, 어깨)은 포즈 모델의 점으로 같은 방식입니다. 만들었습니다(2026-10-21): 항목 `bodies` = MediaPipe Pose Landmarker full(Apache-2.0, float16 v1, 9.4 MB, 커밋 대신 버전 경로 고정·sha256), 점 33개를 레이어에 두고 어깨·팔·허리·골반·다리 굵기(몸의 축이나 뼈를 가로질러, 가장자리 밖으로 서서히)와 다리 길이(골반 아래를 축을 따라 늘임). 사람 마스크는 쓰지 않음(점만으로 띠의 폭을 정함); 배경의 곧은 선이 가까우면 같이 휨.
- 피부 보정(잡티는 지금의 `heal` 스팟, 피부 결은 `face:1.skin` 마스크의 부드럽게)도 대상 문법으로 이어집니다. 새 레이어가 아닙니다.

### 생성: 굽기와 같은 길 (지움, 2026-10-23)

생성은 F1의 굽기(`bakeFlow`)와 같은 모양의 flow 하나(`generateFlow`)입니다. 문서를 읽고 → 창의 포트 `generate({ image, mask, prompt, seed, variants })`가 그리고 → 결과를 에셋으로 두고 → 마스크한 Pixels 레이어를 넣는 순수 편집(Undo 하나)입니다.

- 레이어는 어떻게 만들어졌는지를 값으로 가집니다(`generated: { model, prompt, seed }`). 그래서 "다시 만들기"는 같은 프롬프트, 새 seed입니다.
- 후보를 여럿(기본 3장) 만들고 레이어가 모두 에셋으로 갖습니다. 사람이나 AI가 고르면(`variant`) 그 그림이 보입니다.
- 바깥 넓히기는 캔버스를 키우는 단계(지금의 크롭·크기)와 생성 채우기를 이은 편집입니다.

### 오래 걸리는 일

- 진행은 지금처럼 `context.status('…')`로 캔버스에 보이고, 데스크톱의 AI 표시(구체)가 움직입니다.
- MCP 호출은 끝날 때까지 기다리고, 그동안 진행 알림(progress notification)을 보냅니다. 2분을 넘을 수 있는 일(큰 생성)은 바로 "만드는 중"으로 답하고, 같은 호출을 다시 하면 결과를 줍니다.
- 모델이 없으면 받기를 먼저 묻습니다(크기와 함께). 에이전트에게는 "모델이 필요합니다: 1.2 GB, 사람이 허락해야 합니다"로 답하고, 사람이 허락하면 이어 갑니다.

## 4. UI/UX: 모델이 보이지 않게

새 화면(desktop: AI 영역 + 비기너 편집, 그다음 화면)을 설계할 때 쓰는 원칙입니다. 지금 화면에 버튼을 더하지 않습니다.

1. **모델 이름은 보이지 않습니다.** 사람은 "얼굴", "하늘", "지우기", "더 크게"를 봅니다. BiRefNet·SAM 같은 이름은 설정의 "모델" 목록(크기·지우기)에만 있습니다.
2. **사진이 스스로 알아봅니다.** 사진을 열면 뒤에서 장면을 분석합니다(싼 것만). 캔버스에서 사람·얼굴·하늘 위에 커서를 두면 지금의 레이어 고르기(`CanvasPicker`)처럼 윤곽과 이름이 나오고, 누르면 그 대상이 골라집니다. 레이어를 고르는 것과 같은 동작이라 배울 것이 없습니다.
3. **고른 것이 할 일을 정합니다.** Beginner의 맥락 막대(레이어 종류마다의 등록부)를 대상에도 엽니다.
   - 얼굴: 얼굴 폭·턱선·눈 크기의 손잡이 셋. "모든 설정"을 펼치면 나머지.
   - 사람·물체: 지우기, 따로 떼기(새 레이어), 그것만 보정.
   - 하늘·배경: 바꾸기(생성), 그것만 보정, 흐리게(깊이).
   - 영역: 지우기, 채우기(글로), 넓히기.
4. **AI와 사람이 같은 손잡이를 씁니다.** "얼굴 조금 작게"라고 말하면 AI가 `face` 레이어를 제안하고, 제안 바와 함께 그 얼굴의 맥락 막대가 AI가 고른 값으로 열립니다. 사람은 Accept하거나 손잡이를 조금 옮깁니다. AI는 시작점을 정하고 사람은 마무리합니다.
5. **생성은 고르는 경험입니다.** 후보 3장이 사진 위에서 바로 바뀌어 보이고(좌우로 넘김), "다시 만들기"는 같은 자리에 있습니다.
6. **받기는 일 앞에서 한 번.** 처음 지우기를 누르면 그 자리에서 "지우기 모델 52 MB를 받습니다"와 진행이 보입니다. 받은 뒤에는 오프라인으로 됩니다. 생성처럼 큰 묶음은 기기 메모리를 먼저 보고, 모자라면 "이 기기에서는 느립니다"라고 말합니다.
7. **웹은 desktop 앱을 권하는 자리입니다.** 웹에서 생성을 누르면 `/desktop`으로 이어집니다("생성 채우기는 desktop 앱에서, 기기 안에서"). 웹에서도 되는 것(이해, 작은 변환)은 웹에서 그대로 합니다.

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
| M0 기반 | 모델 카탈로그와 테스트 벡터, `RenderContext.infer`, `ModelStore`와 `device()`(웹·desktop·메모리, 계약 테스트), desktop의 `utilityProcess` 실행기(OS마다 CoreML·DirectML·CUDA·CPU), 분석 결과 저장, `cutout`을 포트 뒤로 옮김 | 지금의 누끼가 모든 플랫폼에서 그대로, 새 레이어는 BiRefNet. 모든 실행기가 테스트 벡터를 통과 |
| M1 장면과 대상 | 얼굴·랜드마크·사람 마스크, 영역(하늘·머리카락·피부), 글로 찾기 + 클릭 분할, `get_scene`, 대상 문법, `scene` 마스크, `select_area`의 `target` | "하늘만 밝게", "왼쪽 사람 골라"가 한 호출 |
| M2 얼굴 다듬기 | `face` 레이어, 말 → 손잡이 표와 눈금, `reshape_face`, `check` 항목, 벤치 작업 "얼굴 조금 작게" | 벤치에서 한두 호출로 자연스러운 결과 |
| M3 지우기·고치기 | 모델 채우기(`inpaint`의 방식에 `model`), 조금 넓히기(캔버스 크기 레이어의 새 테두리를 모델 채우기; 많이는 M4), 키우기, 노이즈 없애기, 깊이로 배경 흐림, 몸 다듬기 | 큰 물체 지우기가 PatchMatch보다 나음(비교 그림) |
| ~~M4 생성~~ 지움(사용자, 2026-10-23) | FLUX.2 klein 4B를 stable-diffusion.cpp로 시험(Mac 16 GB의 Metal, Windows VRAM 8 GB GPU의 Vulkan·CUDA에서 512·768·1024 px의 시간과 최대 메모리), 생성 묶음(선택해서 받음, 메모리 확인), `generateFlow`, 후보(작게 만들고 고른 것만 원본 크기), 넓히기·배경 바꾸기 | 기준 기기(Mac 16 GB, Windows VRAM 8 GB)에서 1분 안에 후보 3장 |

넣기 전에 정리할 것: 라이선스 고지(Apache NOTICE, CC-BY 출처, OpenRAIL 사용 제한을 사용자에게 전함)를 앱의 "모델" 목록과 `/desktop` 페이지에 두고, 법무 검토가 필요한 것(위 "피할 것"의 뒷부분)은 쓰기 전에 정합니다.

각 단계는 지금의 계약 그대로입니다: 엔진 → 순수 편집과 Vitest → 스키마 UI → MCP(저절로) → 한국어 → 테스트. 화면은 새 화면 설계에서 붙입니다.

## 진행 기록

브랜치 `feat/local-models`.

- **2026-10-08 M0 일부 + M2 얼굴 다듬기**:
  - 엔진: 모델 카탈로그와 받기·검증(`models/`), 첫 항목 MediaPipe Face Landmarker(3.76 MB, Apache-2.0). 새 속성 종류 `prop.landmarks`(모델이 찾은 점, 0–1, 사람이 입력하지 않고 MCP 스키마·요약·에이전트가 읽는 값에서 빠짐). `face` 레이어(`layers/face/`): 478점 중 89점(윤곽 36, 눈 16 × 2, 바깥 입술 20, 코끝)을 값으로 저장하므로 다른 기기에서 모델 없이 같게 그려짐. 손잡이 9개(얼굴 폭, 턱선, 턱, 이마, 머리 크기, 눈 크기, 눈 사이, 미소, 입 너비, 모두 −100–100)가 얼굴의 점을 옮기고, 그 둘레를 매끈한 변위장(가우시안 가중, 눈·코·입과 얼굴 밖 고리는 고정점)이 따라가며 리퀴파이의 `LiquifyField`·`displacePixels`로 읽음. 장은 4칸마다 셈하고 사이를 채움(4000 px 사진의 큰 얼굴 100–150 ms). 얼굴의 축을 따르므로 기운 얼굴도 그 축으로 휨.
  - doc: `reshapeFace`(그 얼굴의 레이어가 있으면 거기서 `set`/`by`, 없으면 캔버스 단계 바로 위·모든 레이어 아래에 새로: 위의 글자·도형은 휘지 않음), `faceFlow`와 창의 새 포트 `faces()`(레이어 아래 그림의 얼굴, 왼쪽부터 번호).
  - 에디터: `shared/models`의 `findFaces`(MediaPipe Tasks Vision 1.1.0, jsDelivr 고정, CPU delegate라 모든 기기에서 같은 점; 모델은 `modelBytes`), `photoPorts`의 `faces`(레이어 아래 프레임을 긴 변 1280 px로), 화면이 부를 `reshapeFace(photoId, { face, set, by })`(아직 버튼 없음).
  - MCP: `get_scene`(얼굴 번호와 상자, 다듬은 얼굴은 그 레이어와 값), `reshape_face`(`set`·`by`, 결과에 바뀐 값·윤곽이 움직인 정도·±30을 넘으면 알림), `help("faces")`(말 → 손잡이와 정도: §6의 표). `DIRECTOR_INSTRUCTIONS`는 상한까지 8바이트만 남아 줄을 더하지 않았고, `help()` 목록과 `reshape_face` 설명이 `help("faces")`로 이끕니다.
  - 테스트: 엔진(장의 방향·범위, 미리보기와 원본이 같음, 카탈로그 규칙, 받기·해시 거절·저장 실패), doc(레이어 자리, 같은 얼굴의 레이어 고침, ±100, 없는 얼굴), director-tools(도구와 `help("faces")`, 점이 에이전트에 가지 않음), E2E `faces.spec.ts`(대역 모델 `stubFaceModel`: OPFS에 둔 모델이라 받지 않음, 턱이 들어오고 얼굴 밖은 그대로).
- **2026-10-08 모델 관리와 Claude Code 기준 다듬기**(사용자: "항목에 최적 모델을 찾아서 제공, 업그레이드/교체/삭제, 클로드 코드 기준으로 최적화 — 잘되면서 작아지는 것"):
  - 카탈로그를 항목별로(`MODEL_ITEMS`: id, 이름, 하는 일, 포토샵·일러스트레이터 기능 이름, 모델 목록은 지금 것 먼저). 기기에 둔 자리는 `models/<항목>/<모델 id>/<해시 16자>/<파일>`.
  - 에디터: `modelFor`(지금 모델이 기기에 있으면 그것, 아니면 기기에 있는 예전 것(업데이트 전까지), 아니면 지금 것을 받음), `updateModel`(지금 것을 받은 뒤 예전 것을 지움), `removeModel`(받는 중이면 멈추고 항목 폴더를 지움, 다음에 쓸 때 다시 받음), `modelStates`(항목마다 지금 모델·기기에 있는 것·업데이트 있음·용량). 사진 기록의 용량에서 모델을 뺌. Vitest(`editor/test/shared/models.test.ts`: 한 번만 받음, 업데이트 전까지 예전 것, 지우고 다시 받음).
  - MCP: `models`(read)와 `manage_model`(write: 사람이 허락한 Change directly에서만, 업데이트·삭제는 toast로 알림).
  - 벤치(`docs/bench/README.md` "얼굴"): face-slim(한국어), face-pick(두 사람 중 오른쪽). 처음 109k → 46k 입력 토큰, 15 → 8턴, 모두 성공. `help("faces")`에 부르는 꼴과 한 스크립트 예, 결과의 `moves`(윤곽·눈·입), 미소·눈 크기를 "조금"이 보이게 키움.
- **2026-10-08 이미지 추적**(브랜치 `feat/image-trace`; 2026-12-29에 S-57이 우리 셈으로 바꿈): VTracer 1.0.0-alpha.4의 WASM(jsDelivr 고정, sha256 확인)을 렌더 워커에서 돌리는 글루(`engine/src/trace/vtracer.ts`, npm 글루는 Node용이라 바이트에서 만들게 옮김), 워커 `trace` 요청(보이는 그림이나 레이어 하나, 긴 변 1200 px), 프리셋 logo·sketch·photo와 색 2–32. `traceFlow`(포트 `trace`) → `readSvg` → 색마다 경로를 이어 `evenodd`(`joinColors`) → `importSvgLayers`로 새 판 하나, Undo 하나, 점 48 000개 상한. 에디터 `tracePhoto`(버튼 없음), MCP `trace`(경로마다 색). 테스트: 엔진(실제 WASM으로 글루), doc(합치기·흐름), director-tools(도구), E2E `trace.spec.ts`(`stubVtracer`). 아직: 영역 → 작업 경로(Make Work Path), 흰 배경 빼기(Ignore white) 같은 선택지.
- **2026-10-08 누끼는 BiRefNet, 지우기는 LaMa**(사용자: "누끼를 BiRefNet으로, 지우기를 LaMa로"):
  - 카탈로그: `cutout` 항목 = BiRefNet lite 1024 float16(MIT, 114.8 MB, WebGPU 필요, `needs`) 다음 U²-Netp 320(Apache-2.0, 4.6 MB, 모든 기기). `erase` 항목 = Big LaMa 512(Apache-2.0, Carve의 ONNX, 208 MB, `faster: ['webgpu']`: WebGPU면 그것으로, 아니면 CPU). 기기는 돌릴 수 있는 첫 모델을 씀(`currentModel`, `onWebgpu`).
  - 워커가 모델을 받는 길: 워커가 `{ type: 'model', item, can }`을 보내면 창의 모델 저장소(`provideModelsToEngine`, `modelFor`: 받기·해시 확인·보관)가 파일 바이트를 넘김(transfer). 워커의 `onnxSession(item)`(`render/onnx.ts`)이 ONNX Runtime Web 1.23(jsDelivr, WebGPU 모델은 `ort.webgpu` 묶음)으로 세션을 한 번 만들고, 업데이트·지우기는 `forget-model`로 놓음. 그래프의 경고는 `logSeverityLevel: 3`으로 콘솔에 내지 않음.
  - `inpaint` 레이어의 `fill`: `model`(지우기 모델: 구멍 둘레의 정사각형을 512로 줄여 채우고 다시 키워 구멍 안에만) 또는 `texture`(PatchMatch, 받을 것 없음; 기본값이라 예전 문서는 그대로). MCP `retouch`의 `remove`는 모델, `fill`은 질감. 에디터 `removeArea(photo, area, fill = 'model')`.
  - 실제 모델로 확인(Chrome, 실제 CDN): BiRefNet은 가방·머리카락이 깨끗(받기 포함 25 초). LaMa는 가방의 로고를 천의 질감으로 지움: WebGPU 1.7 초, CPU 16 초(첫 번째는 208 MB 받기 포함 35–47 초). VTracer는 실제 사진에서 0.2–1.6 초.
  - E2E: 모델 파일을 OPFS에 미리 둠(`keepModelFiles`, 크기만 맞춘 0과 맨 앞의 모델 id), 대역 런타임(`standInOnnx`)이 id로 모델을 고름(누끼: 왼쪽 절반, 지우기: 둘레 평균색). `stubCutoutModel`·`stubEraseModel`. 망가진 받기는 해시가 틀린 파일로(HTTP 오류는 브라우저가 콘솔에 씀).
- **2026-10-09 화이트 밸런스와 색감 맞추기**(브랜치 `feat/colour-match`, 모델 없음, 2차의 "세트의 색이 제각각, 흰 배경이 분홍·파랑, 제품 색이 달라 반품"): 엔진 `balance` 레이어(프레임 `area` 안의 가장 밝은 10%를 R+G+B로 골라(채널마다 치우치지 않아 노이즈가 색을 만들지 않음, 날아간 픽셀은 뺌) 선형 빛에서 평균 → Bradford 적응으로 그 밝기의 D65 흰색으로; 기본은 사진 전체라 흰 배경·셔츠·벽을 스스로 읽음, `core/white-balance.ts`)와 `match` 레이어(`photos`의 기준 사진 하나, Oklab에서 Reinhard 평균·퍼짐 옮기기, 밝기 `light`와 색 `color`를 따로, 퍼짐 비는 ½–2배로 묶음, `keepWhites`면 흰색·검은색에 가까운 픽셀은 계산에도 안 들고 바뀌지도 않음, 통계는 긴 변 256 px 사본이라 미리보기와 원본이 같음, `core/color-match.ts`). 툴 White Balance·Match Color와 도구 페이지(영어·한국어). `check`가 가장 밝은 고른 부분(`lightest`: 상자와 색)을 말해 에이전트가 그 상자를 `area`로 줌(목록 설명은 7 500자 상한에 1자 남아 늘리지 않음). 실제 샘플 사진으로 확인: 배낭 사진의 푸른 벽이 중립, 따뜻하게 틀어 놓은 인물 사진이 셔츠로 돌아옴(전체 평균을 쓰면 피부 때문에 청록으로 넘쳐서 가장 밝은 10%로 바꿈). 테스트: 엔진 Vitest(`test/core/color.test.ts`), director-tools(`lightestPart`), E2E `engine/colour.spec.ts`. 아직: 레시피 예시(프레임이 사진마다 달라 넣지 않음), Samples 예시.
- **2026-10-09 제품 사진**(브랜치 `feat/product-photos`, 사용자의 아픔 1: 셀러가 사진을 한 장씩 오픈마켓용으로 만듦): 피사체 마스크로 맞추는 캔버스 레이어 `framing`(`core/subject.ts`의 `subjectBox`·`frameAround`, 비율·여백·가운데/아래 여백 위·배경색), `cutout`의 바닥 그림자(`contactShadow`: 넓고 옅은 타원 + 좁고 진한 타원, 새 배경과 피사체 사이), 툴 `center-product-photo`(Amazon·Etsy·Naver Smartstore 크기, 도구 페이지 영어·한국어), 레시피 Marketplace Ready. 마켓 규칙은 각 도움말에서 확인(아마존: 순백, 이미지의 85%, 긴 변 1000 px 이상; Etsy: 가로·세로 2000 px 이상, 첫 사진은 가로나 정사각형; 스마트스토어: 1000×1000), 쿠팡은 셀러 로그인 뒤라 확인하지 못해 뺌. 실제 모델로 백팩 사진을 보고 그림자를 다듬음. 테스트: 엔진(상자·틀·그림자), E2E `product-photos.spec.ts`(대역 모델: 가운데·여백, 아래 여백 위, 두 사진에 한 레시피, 그림자).
- **2026-10-09 피부 보정**(브랜치 `feat/skin-smoothing`, 사용자 고통: 결은 남기고 톤만 고르게, 플라스틱처럼 되지 않게): 새 레이어가 아니라 `face` 레이어의 값 둘 `skin`(0–100, 고르게 하는 정도)·`texture`(0–100, 남길 결, 기본 100). 얼굴마다 레이어 하나(얼굴 다듬기와 같은 레이어, 다듬기 전의 점 자리에서 먼저 보정한 뒤 휨). 얼굴이 지니는 점에 눈썹 10 × 2와 콧구멍 둘레 8을 더함(117점). 피부 마스크(`layers/face/skin-mask.ts`): 윤곽 − 눈·눈썹·입술·콧구멍(각각 얼굴 크기의 1.5% 여유), 가장자리는 안쪽으로만 4% 동안 차오름(밖과 눈은 한 픽셀도 바뀌지 않음). 보정(`retouch/skin.ts`, 순수 함수): 얼굴이 400칸 높이인 격자(작은 얼굴은 원래 픽셀)에서 저주파(0.8% 흐림)를 guided filter(`retouch/guided-filter.ts`, 반경 6%, 밝기는 16, 색은 40 차이 아래를 고르게: 붉은기를 더 많이)로 고르게 하고, 바뀐 만큼과 저주파를 원래 크기로 이중 선형으로 읽어 고주파는 `texture`만큼 남김. 반경이 모두 얼굴 크기의 비율이라 미리보기와 원본이 같음. 실제 사진(id-photo, portrait-mode, 실제 MediaPipe)에서 보니 50이 자연스럽고 100은 눈 밑·볼의 얼룩까지 고르게 하며, 둘 다 모공과 눈·입술·잔머리의 가장자리가 그대로임; `texture` 50은 이미 흐려 보여 "도자기 피부"만 70. 목·귀까지 피부색으로 넓히기는 하지 않음(옷·배경·머리카락이 같은 색이면 번지고, 그늘진 목은 따로 마스크가 필요). 반측면 얼굴의 먼 쪽 윤곽은 머리카락에 걸리지만 guided filter가 가닥의 가장자리를 지켜 눈에 띄지 않음. MCP는 `reshape_face`의 `set`·`by`에 `skin`·`texture`(새 도구 없음), `help("faces")`에 "피부 보정 50 · 자연스럽게 35 · 많이·뽀얗게 75 · 도자기 피부 texture 70". 레시피는 얼굴의 점이 사진마다 모델에서 와야 해서 넣지 않음. 테스트: 엔진(채우기, guided filter, 얼룩은 줄고 모공은 남음, 밖은 그대로, 격자와 미리보기·원본이 같음, 마스크), doc·director-tools(같은 레이어, 0–100, 바뀐 값), E2E `skin.spec.ts`(대역 모델, 볼의 얼룩이 줄고 눈과 얼굴 밖은 그대로).
- **2026-10-09 증명사진 한 번에**(브랜치 `feat/id-photo`): 서류 규정을 데이터로(`ID_PHOTO_SPECS`: 한국 여권 3.5 × 4.5 cm·머리 3.2–3.6 cm·500 KB, 반명함 3 × 4 cm(머리 규정 없음: 머리를 높이의 60%로), 미국 여권 2 × 2 in·1–1 3/8 in, 일본 여권 34 ± 2 mm, 프랑스 32–36 mm(흰 배경 금지, 밝은 회색), 중국 비자 28–33 mm, 캐나다 여권 31–36 mm; 모두 정부 페이지에서 확인한 숫자만, 명함판과 EU 공통 규정은 정부 페이지를 찾지 못해 뺌). `idPhotoFit`이 얼굴의 점으로 크롭을 정하고(머리를 규정의 가운데 높이로, 눈 사이를 가운데에, 남는 높이의 1/3을 위에), `makeIdPhoto`가 passport-photo 단계(+ 새 필드 `maxKB`: 픽셀은 그대로 품질만)와 누끼 배경 단계(`layer:cutout`: Change Background Color의 JPEG 설정이 뒤에서 용량 제한을 덮었으므로, ID Photo 레시피도 이것으로 바꿈)를 Undo 하나로. 한국·미국·일본·캐나다 여권은 편집한 배경을 거절하므로 기본은 배경을 그대로 두고 그렇게 말함. 포트 `faces('photo')`(크롭 전 원래 사진). MCP `id_photo`(결과에 머리 크기와 규정, 배경, 적용됐으면 파일 KB). 테스트: doc(합성 얼굴), director-tools, E2E `id-photo.spec.ts`(대역 얼굴·누끼 모델, 띠로 정수리·턱 자리 확인, 40 KB 제한). `help()` 상한 3 900 → 3 950.
- **2026-10-09 키우기**(브랜치 `feat/upscale`, 사용자 고민: "이 사진을 A3로 뽑을 수 있나, 안 되면 키워 줘"): 모델 항목 `upscale`(Real-ESRGAN x2plus·x4plus fp16, WebGPU 필요 / realesr-general-x4v3 fp32, 모든 기기). 고른 근거: 샘플 사진 3장을 줄였다가 키워 원본과 비교(PSNR은 세 모델 모두 bicubic보다 낮음: GAN이 디테일을 그리므로 눈으로 판단), Chrome WebGPU(M 시리즈)에서 메가픽셀당 x2plus 7초·x4plus 28초·general 10초, WASM CPU에서 general 67초·x2plus 4분·x4plus 17분이라 큰 모델은 WebGPU만. 엔진 `upscale` 레이어(겹치는 타일과 페이드, 투명도, 4분의 1씩 진행, 캔버스 한도를 넘으면 거절, 미리보기는 모델 없이 같은 크기, 마지막 결과 하나 보관), 툴 Upscale Image와 도구 페이지(영어·한국어), MCP `check`의 `print`(종이 위 dpi와 필요한 배율). 테스트: 엔진 Vitest(타일이 덮고 겹침, 지역 모델이면 통째와 같음, 이음매가 사라짐, ×4를 반으로, 투명도, 진행), director-tools(종이 읽기, dpi, `check`), E2E `upscale.spec.ts`(대역 모델은 최근접 이웃: 줄무늬 가장자리가 그 자리, 4×·2× 크기, A4 dpi, 너무 크면 그대로). 실제 모델로 Chrome에서 확인(WebGPU x4plus·x2plus, WebGPU 끈 Chrome에서 general). 학습 데이터: DF2K(DIV2K "학술 연구만" + Flickr2K) + OST — §2 "정할 것" 1과 같은 회색 지대이고, 지금은 모델 라이선스(BSD-3-Clause)를 기준으로 넣음. 아직: 에이전트에게 단계 오류(거절·모델 실패)를 알리기(지금은 입력을 그대로 넘기고 화면에만 표시), shader-f16이 없는 WebGPU 기기에서 fp16 파일이 도는지(BiRefNet과 같은 문제), 얼굴 복원(RestoreFormer++), 우리 저장소로 다시 올리기.
- **2026-10-09 노이즈 줄이기**(브랜치 `feat/denoise`): 항목 `denoise`에 SCUNet real **GAN** 가중치(`deepghs/image_restoration`의 `SCUNet-GAN.onnx` 91 MB, 커밋 고정·sha256; 코드 Apache-2.0, 가중치를 낸 KAIR 저장소가 MIT이고 가중치에는 따로 적히지 않음, 카드 MIT). 같은 저장소의 PSNR 파일이 KAIR `scunet_color_real_psnr`과 같은 출력(최대 차 0.0002)임을 확인. 노이즈·JPEG 12 품질 샘플을 직접 보고 고름: PSNR은 피부가 밀랍처럼 되고 GAN은 모공·머리카락이 남음. 엔진: `core/tiles.ts`의 `mapTiles`(고정 크기 타일, 겹친 곳은 경사 가중으로 섞어 이음새 없음, 작은 그림은 거울로 채움; Vitest), `denoise` pixel 레이어(`heavy`, `strength` 0–100: 입력과 섞음, 0이면 모델을 돌리지 않음; 불투명도·블렌드·마스크는 그대로), 512 타일·32 겹침. **런타임을 ONNX Runtime Web 1.30으로**: 1.23의 WebGPU는 SCUNet 셰이더를 못 만듦. BiRefNet·U²-Netp·LaMa는 두 버전이 같은 출력(LaMa·U²-Netp 0 차이, BiRefNet 로짓 평균 0.017). 시간(M1 Pro, 다른 작업으로 부하 있음): WebGPU 100만 화소에 약 15초, CPU(WASM 1스레드) 약 2분, 두 결과 차이는 최대 1 단계. **미리보기는 2048 사본에 모델을 돌림**(원본 크기로 셈하고 줄여 보이는 위 계획과 다름): 워커의 미리보기에는 사본만 있고, 줄이면 노이즈가 이미 줄어 남은 것을 모델이 걷어 내므로 결과가 같은 깨끗한 그림(원본 → 줄임과 줄임 → 모델의 평균 차 5/255로 눈에 같음). 세기는 계획의 불투명도 대신 `strength`(불투명도는 레이어의 것으로 남김). 툴 Reduce Noise(`reduce-noise`, 도구 페이지 영어·한국어), 레시피 Low-Light Rescue(노이즈 줄이기 → 그림자 올리기·조금 따뜻하게). E2E `denoise.spec.ts`(대역 모델은 타일마다 5×5 상자 흐림: 거친 평면이 고르게, 세기 0은 그대로, 받지 않음). 아직: 진행률(상태 글에 숫자를 넣을 수 없음), 노이즈 정도 입력(SCUNet은 블라인드라 없음; DRUNet이면 σ), CPU에서 큰 사진은 수십 분이라 "느립니다" 안내.
- **2026-10-09 타일 하나로**(`feat/local-models`에 합칠 때): 업스케일의 `layers/upscale/tiles.ts`와 노이즈 줄이기의 `core/tiles.ts`(`mapTiles`)가 같은 일(겹친 타일, 이음매 없이 섞기)이라 `core/tiles.ts`의 `runTiles` 하나로 합침. 업스케일의 것(배율, 투명도, `TileSink`)에 고정 크기 모델(`fixed`: 늘 `tile` × `tile`, 그림 밖은 거울)을 더함. 섞기는 앞 타일 위로 서서히 들어오는 방식 하나.
- **2026-10-11 모델 워커**(사용자: "AI 때문에 UI/UX가 멈추는 일이 없으면"): 모델이 두 곳에서 돌았음. ONNX(누끼·지우기·키우기·노이즈)는 렌더 워커에서 돌아 CPU(WASM)로 도는 동안 그 워커가 다른 사진·프레임에 답하지 못했고, 얼굴(MediaPipe `detect`)은 창에서 돌아 화면이 멈췄음. 둘 다 엔진의 모델 워커(`packages/engine/src/model-worker`)로 옮김: 렌더 워커의 레이어는 같은 모양의 `onnxSession`(`render/onnx.ts`, `run`마다 포트로 건너감, 입력은 사본을 transfer), 창은 `renderEngine.findFaces`(그림을 transfer). MediaPipe는 모듈 워커라 모듈 로더(`forVisionTasks(base, true)`: `vision_wasm_module_internal`, 고전 로더는 `ModuleFactory`를 전역에 두지 못함). 업스케일의 모델 id는 `modelOf`(세션 없이 파일만). 모델 파일은 모델 워커가 창에 받고(렌더 워커는 이제 모델 바이트를 갖지 않음), 모델 워커가 죽으면(`models-lost`) 물은 것이 실패하고 다음에 다시 띄움. 별도 프로세스(desktop `utilityProcess`)는 하지 않음: 화면이 멈추지 않는 데는 스레드로 충분하고 웹과 길이 갈라짐. E2E: 대역이 스레드를 붙잡게(`hold`) 하고 다른 사진이 그동안 저장되는지, 얼굴을 찾는 동안 창의 타이머가 1.5초 넘게 멈추지 않는지(`engine/model-thread.spec.ts`, desktop `models.spec.ts`); 예전 코드에서는 둘 다 실패(다른 사진은 모델이 끝날 때까지, 창은 4.0초 멈춤).
- **2026-10-20 라이트룸의 AI 마스크**(하늘·사람·물체·깊이 범위, 기술만, 화면은 아직): 새 영역 모양 넷이 선택과 살아 있는 마스크(`mask: 'area'`) 둘 다로 씀(`core/area.ts`, `areaUsesModel`, 보던 그림 `upTo`·`from`). 모델 파일은 모두 직접 받아 sha256을 적음.
  - 하늘 `sky`: 항목 `sky` = skyseg(U²-Net 320, `JianyuanWang/skyseg` 커밋 고정, MIT, 176 MB, WebGPU면 빠름). 계획(깊이 모델의 무효 영역)과 달리 전용 모델: MIT인 하늘 분할 ONNX가 있었고 깊이 모델보다 경계가 나음. 위에 닿지 않는 작은 조각(2% 미만)은 지움(`selection/sky.ts`의 `cleanSky`: COCO 사진에서 흰 헬멧을 하늘로 본 것).
  - 사람 `people { person, parts }`: 항목 `people` = MediaPipe Selfie Multiclass 256(Apache-2.0, 16 MB, 모델 워커의 ImageSegmenter, 긴 변 512 사본) + 이미 있는 Face Landmarker의 점 478개 중 필요한 것(눈·눈썹·입술 안팎·홍채). 사람은 분할의 이어진 조각을 얼굴로 나눠(한 조각에 얼굴이 여럿이면 얼굴 쪽으로) 왼쪽부터 번호(`selection/people.ts`의 `splitPeople`, 16명까지). 부분: person·face-skin·body-skin·hair·clothes(분할), eyebrows·sclera·iris·lips(얼굴 점의 다각형), teeth(입술 안쪽에서 밝고 옅은 색). 렌더 워커는 긴 변 1536 사본으로 `findPeople`. MCP `get_scene`의 `people: true`가 번호와 상자.
  - 물체 `object { rect, strokes }`: 항목 `objects` = SAM 2.1 hiera tiny(`onnx-community/sam2.1-hiera-tiny-ONNX` 커밋 고정, Apache-2.0, 인코더·디코더와 각자의 외부 데이터 네 파일 155 MB). 계획의 small 대신 tiny(웹에서도 받을 만한 크기). 인코더는 1024 사본에 한 번(입력마다 기억), 디코더는 상자와 붓질 위 점(16개까지)마다. 상자를 안 주면 붓질의 상자. 모델 워커의 ONNX가 외부 데이터(`ModelFile.externalData`)와 int64 텐서를 받게 함. 경계를 BiRefNet으로 다듬는 것은 아직.
  - 깊이 범위 `depth { near, far, feather }`: 항목 `depth` = Depth Anything V2 Small(`onnx-community/depth-anything-v2-small` 커밋 고정, Apache-2.0, 99 MB). 계획의 MoGe-2 ViT-B(419 MB) 대신 작은 것으로 먼저: 영역 고르기에는 상대 깊이로 충분. 짧은 변 518(14의 배수) 사본, 이 사진의 1%–99%로 0(가장 가까움)–100(가장 멂)(`selection/depth.ts`).
  - 기능 `select-sky`·`select-people`·`select-object`·`depth-range`, MCP는 새 도구 없이 `select_area`의 `kind`(`people`, 깊이는 `xy: [near, far]`·`tolerance`). 테스트: 엔진 Vitest(`test/selection/ai-masks.test.ts`), doc(물체 reframe), director-tools(`areas`, `face`, inventory), E2E `engine/ai-masks.spec.ts`(대역 ONNX와 MediaPipe ImageSegmenter 대역).
  - 라이트룸과 다른 점: 닿아 있는 사람 중 얼굴이 안 보이는 사람은 옆 사람과 합쳐짐, 분할은 사진 전체 한 번(사람마다 잘라 다시 보지 않음)이라 단체 사진의 작은 사람은 거침, 이는 색으로 찾음, 하늘·물체·깊이는 처음에 큰 파일을 받음.
- **2026-10-20 라이트룸의 People**(얼굴로 사람 찾기, 기술만, 화면은 아직): 항목 `identity` = SFace 2021 Dec(`opencv/face_recognition_sface` 커밋 고정, Apache-2.0, 37 MB, CPU로 충분). 얼굴은 이미 있는 Face Landmarker의 점에서 눈 가운데·코끝·입꼬리 다섯 점을 뽑아 ArcFace 자리로 닮음 변환(최소 제곱)으로 112 px 정사각형에 세우고(`layers/face/identity.ts`의 `fivePoints`·`alignFace`), 모델의 128개 수를 길이 1로(소수 넷째 자리) 둠. 같은 사람은 코사인 0.45 이상(`SAME_PERSON`: 모델의 0.363은 얼굴 둘을 견줄 때의 값, S-42). 24 px보다 작은 얼굴은 뺌. 모델 워커의 `findIdentities`(얼굴 찾기 + 맞춰 세우기 + 모델), 창은 `renderEngine.findIdentities`. 색인은 사진 밖, 기기의 `library/people.json`(`doc`의 `people.ts`: 사진(작업 id)마다 얼굴의 상자·수·이름, 다시 보면 겹치고 닮은 얼굴이 이름을 지킴, 이름 없는 얼굴을 닮은 무리로(평균 닮음), 무리마다 가장 닮은 이름을 제안, 이름 붙이기·풀기·빼기·이름 바꾸기(같은 이름이면 합침)·합치기·잊기, 찾기 필터 `people`과 낱말 찾기에 이름). 사진은 열린 것은 그 원본, 닫힌 작업은 기기가 다시 읽을 수 있는 원본(묻지 않음), 아니면 썸네일을 긴 변 1280으로 봄. 기능 `people`, MCP `people`(list·photo·find·name·unname·remove·rename·merge·forget). 테스트: 엔진 Vitest(다섯 점, 닮음 변환, 정렬, 코사인), doc(무리·제안·이름 지키기·읽기), director-tools(`people`), E2E `engine/people.spec.ts`(대역: 얼굴 하나, 수는 얼굴 칸의 평균색). 라이트룸과 다른 점: 얼굴을 손으로 그려 더하는 것은 아직(점이 없으면 맞춰 세울 수 없음), 찾기는 부를 때만(가져올 때 저절로가 아님).
- **2026-10-21 Colorize**(포토샵의 뉴럴 필터, 기술만, 화면은 아직): 항목 `colorize` = DDColor tiny(코드·가중치 Apache-2.0 `piddnad/DDColor` 커밋 2adb63f, ONNX는 Edge Tools의 `edgetools/ddcolor` 커밋 고정·sha256, fp16 가중치·float32 입출력, 135 MB, WebGPU면 빠름). 모델은 512 × 512 회색(밝기 L만, OpenCV의 float Lab·D65)을 보고 색(a, b)만 답하고, 사진의 밝기는 원본 크기 그대로(`filters/colorize.ts`, 순수 함수; 미리보기도 같은 512 사본이라 같은 색). 마지막 두 답은 입력으로 기억. 레이어 값: 자동 색(끄면 사진의 원래 색), 초점(`prop.colorPoints`의 `whole`: 그림의 0–1, 퍼짐은 짧은 변의 %, 근처이고 밝기가 비슷한 곳을 그 색으로, 모델 없이도 손으로 칠함; 캔버스 크기가 바뀌면 같이 옮김), 채도, 시안/빨강·마젠타/초록·노랑/파랑, 색 얼룩 줄이기(모델 색을 흐림). 포토샵의 초점은 모델에 주는 힌트이고 DDColor에는 힌트 입력이 없어 모델 뒤에 칠함. 테스트: 엔진 Vitest(회색 입력, 밝기 그대로, 슬라이더, 초점의 밝기 경계, 얼룩 줄이기), E2E `engine/colorize.spec.ts`(대역: 회색만 받고 왼쪽 빨강·오른쪽 파랑).
- **2026-10-21 골라내기 도움**(라이트룸의 Assisted Culling, 기술만, 화면은 아직): 새 모델 없음. 이미 있는 Face Landmarker의 점으로 눈이 뜬 정도(눈꺼풀 사이 ÷ 눈 너비, 0.14 아래면 감음), 가장자리의 흐림(합성 마무리의 `edgeBlur`, 눈 둘레, 얼굴이 없으면 사진 전체; 긴 변 1280에서 σ 2 px 넘으면 흐림)을 엔진 `layers/face/culling.ts`가 재고, `doc`의 `cullPhotos`가 빼 둘 사진과 이유를 정함(작은 얼굴은 보지 않음, 가장 선명한 얼굴이 초점). 에디터 `cullLibraryPhotos`(People처럼 Recent의 원본을 읽음, 거부 깃발은 고를 때만), MCP `cull`. E2E는 `engine/culling.spec.ts`(눈 감은 얼굴 대역 `closed`).
- **아직**: 사람 마스크로 배경 지키기(지금은 얼굴 둘레의 고정 고리만), `get_scene`의 `main`, 대상 문법, `RenderContext.infer`와 desktop `utilityProcess` 실행기(지금 모델은 모두 엔진의 모델 워커: 얼굴은 한 번 찾고 점만 저장, 누끼·지우기·키우기·노이즈는 ONNX Runtime Web), 큰 구멍을 LaMa 결과에서 PatchMatch로 원본 해상도 질감, 웹·낮은 메모리용 MI-GAN, 모델 목록 화면(V2 디자인 보드 "On this device"), Samples의 얼굴 예시(얼굴 사진을 assets에 올려야 함), 벤치 작업 "얼굴 조금 작게".
- **2026-10-23 생성을 지움**(사용자: "생성이거 빼라 별로다"): 엔진의 `generated` 레이어와 `prop.assets`, 모델 항목 `generate`(FLUX.2 klein 4B)와 `native` 실행 능력(`stable-diffusion-cpp`), `doc`의 `generative.ts`(`generativeFillFlow`·`generativeExpandFlow`·`generateBackgroundFlow`·변형)와 포트 `generate`, 기능 `generative-fill`·`generate-background`·`generative-expand`·`generated-variations`, 에디터의 `features/generative-fill`·설정의 생성기 칸, 플랫폼의 `ImageGenerator`(계약·메모리·desktop 구현, main의 sd-server와 IPC), MCP `retouch`의 `generate`·`canvas_size`의 `fill: "generate"`. 선택 영역의 상자를 재는 `maskBounds`는 `core/mask-bounds.ts`로 남김(자르기에 씀).
