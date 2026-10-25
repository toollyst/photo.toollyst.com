# GPU 32비트 엔진 계획

렌더 엔진을 WebGPU 위의 32비트 float로 한 번에 옮깁니다. 포토샵의 16·32 Bits/Channel과 라이트룸처럼 레이어 사이를 잘게, 잘리지 않게 계산하고, 지금보다 빠르게 합니다. 세게 보정해도 하늘·피부·그라디언트가 띠 지지 않고, 하이라이트가 잘리지 않습니다.

**사용자의 결정**(2026-10-23):
- WebGPU로 한 번에 갑니다. 고성능으로 가고, 점차 올리는 것(8비트 캔버스 위의 float16)은 하지 않습니다.
- 메인은 Electron + WebGPU입니다. Tauri + 전부 Rust는 하지 않습니다: 픽셀 계산은 둘 다 Metal로 같은 GPU를 써서 속도가 같고(24 MP 한 패스 5.3 ms, 메모리 대역의 한계 가까이), 앱 크기·메모리의 차이는 받아들일 만합니다.
- 무거운 일(기기 모델, RAW·HEIC 디코딩)은 처음에는 서브 프로세스의 JS·WASM에 맡기고, 재서 무거우면 우리가 빌드한 Rust 네이티브 타깃으로 바꿉니다(§5의 P8).
- 품질이 만족스럽지 않으면 출시를 미룹니다. 그래서 **출시의 문턱은 §3의 기준과 §4의 품질 기준이고, 기준을 넘지 못하면 다음 단계로 가지 않습니다.**

로드맵 F11 끝의 "16비트"를 이 계획이 대신합니다([roadmap.md](roadmap.md) §3).

## 1. 지금 (2026-10-23 확인)

**지금의 엔진**
- 렌더 워커는 레이어마다 결과를 `ImageBitmap`으로 넘기고, 캔버스(`render/canvas.ts`의 `createCanvas`)는 8비트 RGBA입니다. 그래서 어느 레이어든 결과가 0–255로 반올림되고, 하양보다 밝은 값은 다음 레이어 전에 잘립니다.
- 레이어 116종 중 83종이 픽셀을 JavaScript로 직접 읽습니다(`getImageData` 90곳, `withPixels` 46곳, 바이트로 찾는 256칸 표 11곳). 나머지 33종(글자·도형·경로·채우기·그라디언트·판 등)은 캔버스에 그리기만 합니다.
- 섞기는 캔버스의 `globalCompositeOperation`, 블러 등은 캔버스 `filter`입니다.
- Camera RAW(`layers/raw`)는 선형 16비트 카메라 데이터에서 현상하지만 결과를 8비트로 넣습니다. TIFF는 16비트를 읽어도 8비트로 줄이고, PNG·TIFF·PSD 쓰기는 8비트만입니다. (2026-10-25: 여는 쪽은 P2, 쓰는 쪽은 P6에서 고침. §5)
- 브라우저 디코더(`createImageBitmap`)는 16비트 PNG를 8비트로 줄입니다(65535 단계 중 64씩 다른 네 값이 모두 같은 값으로 나옴).
- 캐시 예산(`render/cache.ts`)은 픽셀마다 4바이트로 셉니다.

**WebGPU**(이 Mac: M1 Pro, 32 GB)
- desktop 앱(Electron 44, Chromium 152)의 **워커에서** 됩니다(`navigator.gpu`, Apple Metal 3 어댑터).
  - 기능: `float32-filterable`(32비트 텍스처를 보간해 읽음), `float32-blendable`(32비트로 섞음), `shader-f16`, `subgroups`, `timestamp-query`.
  - 한도: 텍스처 한 변 16384, 버퍼 4 GB(`requiredLimits`로 올려야 함, 기본은 256 MB).
- 24 MP(6000×4000) `rgba32float` 한 장에 픽셀마다 계산하는 패스 하나가 **5.3 ms**입니다. 값도 맞았습니다(0.25 → (0.25×4)^0.8 = 1).
- Playwright의 Chromium 153(E2E)에서도 `--enable-unsafe-webgpu`로 됩니다.
  - `--use-angle=metal`이면 Mac의 GPU를 씁니다.
  - 그 플래그가 없으면 SwiftShader(CPU로 흉내 내는 GPU, `isFallbackAdapter`)를 씁니다. SwiftShader도 32비트 텍스처의 보간을 지원합니다.

## 2. 방식

**하나의 엔진**
- 렌더 워커가 GPU 장치 하나를 갖고, 모든 레이어가 GPU 패스입니다.
- 8비트 길은 남기지 않습니다. 새 엔진이 모든 레이어를 갖추고 §3·§4를 넘으면 한 번에 바꾸고, 옛 길(`ImageBitmap` 렌더러, `withPixels`)은 지웁니다.
- 바꾸기 전까지 옛 엔진이 앱을 그대로 돌립니다. 새 엔진은 엔진 안의 `render/gpu/`에서 자라고 시험으로만 돕니다.

**32비트 float, 잘림 없음**
- 레이어 사이의 그림은 `rgba32float` 텍스처입니다. 값은 0–1을 넘을 수 있습니다: 하양보다 밝은 값과 sRGB 색역 밖의 색(음수)이 그대로 다음 레이어로 갑니다.
- 0–1로 자르는 곳은 8비트로 보여 주거나 내보낼 때뿐입니다.

**작업 공간**
- 값은 지금처럼 sRGB로 인코딩된 값입니다(범위만 넓힌 extended sRGB). 레벨·곡선·블렌드 모드의 결과가 포토샵과 같고 지금 결과와도 같기 때문입니다(G3).
- 물리적으로 빛을 다루는 레이어는 셰이더 안에서 선형으로 바꿔 계산합니다: 노출, RAW 현상, 렌즈 블러, 빛 번짐, HDR 병합.

**그리기 레이어**
- 글자·도형·경로·브러시 자국의 **모양(덮는 정도)**은 캔버스나 GPU 래스터로 그리고, **색·그라디언트·섞기**는 GPU에서 32비트로 합니다. 그래서 그라디언트 채우기에 띠가 생기지 않습니다.
- 색 글꼴(이모지)은 글꼴이 가진 8비트 그림 그대로 넣습니다.

**섞기와 필터**
- 포토샵의 모든 블렌드 모드(분리·비분리), blend-if, 녹아웃, 마스크, 클리핑, 불투명도를 WGSL에 한 번 씁니다.
- 블러·샤픈·왜곡·리샘플(바이큐빅·Lanczos)도 셰이더입니다.

**모델**
- 모델(ONNX, MediaPipe)은 지금처럼 모델 워커에서 돕니다. 입력은 8비트로 충분하므로 GPU에서 읽어 주고, 모델이 내놓은 마스크·그림은 텍스처로 올려 32비트로 섞습니다.

**바뀌지 않는 것**
- 레이어 spec(속성 스키마), `doc`의 편집, MCP 도구, 화면은 그대로입니다. 엔진의 렌더러만 바뀌므로 에이전트의 토큰과 사람의 화면에는 영향이 없습니다.

**모드를 고르지 않습니다**
- 포토샵은 Image › Mode에서 8·16·32를 고르지만, 우리는 늘 32비트로 계산합니다. 사람이 고르는 것은 내보낼 때의 비트 수뿐입니다(8·16·32, 기본은 원본을 따름).

**GPU가 없거나 잃을 때**
- 하드웨어 어댑터가 없으면 SwiftShader로 같은 결과를 냅니다(느림).
- 장치를 잃으면(GPU 프로세스가 죽거나 절전) 장치를 다시 만들고 보이는 사진부터 다시 계산합니다.

## 3. 처음부터 정하는 기준 (사용자, 2026-10-23)

8비트 엔진은 성능·기술의 기준을 먼저 정하지 않아서 생겼습니다. 그래서 GPU 엔진은 아래를 시작할 때 정하고, §4의 시험(G9–G11)과 예산 벤치로 지킵니다.

**한계: 포토샵이 바닥입니다.** 사용자의 말: "한계를 정한 적이 없다. 우리 한계는 포토샵이 최하이고 그 이상이어야 한다."
- 어떤 한계도 포토샵·일러스트레이터·라이트룸 중 가장 큰 것보다 작게 두지 않습니다.
- 지금 브라우저나 기기에서 받은 한계(캔버스 한 변 16384 px, 268 MP)는 우리 한계가 아닙니다. 넘으면 타일로 나눕니다.
- 확인한 숫자:
  - 포토샵 PSB: 한 변 300,000 px(PSD는 30,000 px).
  - 라이트룸 Classic: 긴 변 65,000 px, 512 MP.
  - 일러스트레이터 대형 캔버스: 약 2,270 인치.
- 지금 우리가 포토샵 바닥보다 낮은 곳(2026-10-23 확인, 숫자는 Adobe 커뮤니티·교육 자료의 것이라 공식 문서가 나오면 고침):

  | 무엇 | 바닥(PS·AI·LR 중 큰 것) | 지금 우리 | 어디 |
  | --- | --- | --- | --- |
  | 문서 크기 | 한 변 300,000 px(PSB) | 한 변 16384 px, 268 MP | `render/canvas.ts` |
  | GPU 엔진의 그림 한 변 | 한 변 300,000 px(PSB) | **타일이 올 때까지** GPU 텍스처 한 변(`maxTextureDimension2D`, 이 Mac 16384 px). 넘는 그림(6000 px를 400%로 키우기 등)은 만들기 전에 "too large for the GPU engine yet" 오류로 단계에 보임(전에는 GPU가 거절한 텍스처가 로그만 남기고 투명하게 읽힘, RT-107). 16384는 우리 한계가 아니고 타일(G11)이 목표. 파노라마는 이미 타일로 만듦(`TiledPicture`, 2026-10-25, §5 P4) | `render/gpu/picture.ts` `newPicture`, `render/gpu/tiles.ts` |
  | 파노라마·사진 합치기의 결과 | 포토샵: 문서의 한계(PSB 한 변 300,000 px), 8 GB에서도 스크래치 디스크로 만듦 | 고침(2026-10-25): 제 크기, 줄이지 않음. 한 변을 넘으면 타일(전에는 GPU 쪽도 캔버스 한도 `fitScale`로 말 없이 줄임). 메모리 예산(RAM의 70%)을 넘어도 만듦(RT-154): 샷·결과·중간 그림을 타일로 쥐고 예산의 절반만 메모리에, 나머지는 스크래치 디스크에 두었다가 다시 읽음, 메모리에서 만든 것과 비트까지 같음(가장자리 채우기만 타일마다 채움). 거절은 디스크에 자리가 없을 때뿐("needs about X GB on disk, and Y GB is free"; 전에는 예산을 넘으면 거절). 옛 엔진(8비트)은 P7까지 그대로 줄임 | 엔진 `layers/panorama/gpu.ts` `panoramaTiles`, `layers/stack/gpu.ts`, `stack/budget.ts`, `stack/spilled.ts`, `core/spill-plane.ts`, 시험 `test/stack/budget.test.ts`·`spilled.test.ts`, `test/core/spill-plane.test.ts` |
  | 비트 수 | 8·16·32 | 계산은 8. 열기는 파일의 비트 수로 float에 읽어 작업 공간으로 옮긴 뒤 8비트 엔진에 반올림해 넘기고, 사진이 원본의 비트 수(`Photo.sourceBits`)를 지님(P2). 내보내기는 8·16·32(PNG 16, TIFF 16·32 float, OpenEXR 16·32; 출력 레이어, 에이전트의 `export`·`save_file`, 라이트룸 Export; P6)이고 P7까지는 8비트 단계를 담음 | 이 계획. 출력 레이어 `layers/encode/spec.ts`의 `depth` |
  | LUT 격자 | 256³(Adobe의 .cube) | 고침: 파일의 것, 256³까지, float32(1D는 65536점까지). 0–1 밖의 값과 DOMAIN_MIN/MAX 그대로, 단계는 표를 에셋으로 가리킴(전에는 17³ 바이트로 다시 샘플링해 잘림, RT-97). GPU는 표를 저장 버퍼 한 번에 올리므로 256³(약 200 MB)은 장치의 `maxStorageBufferBindingSize`를 넘으면 오류로 단계에 보임. **표는 GPU에 한 번 올려 두고 다시 씀**(사용자, 2026-10-23): 에셋 id(내용으로 지은 이름이라 같은 id는 같은 표)마다 장치마다 저장 버퍼 하나(`render/gpu/asset-tables.ts`의 `assetTable`), 에셋이 빠지거나 바뀔 때(`setAsset`)·장치를 잃을 때 놓고, 렌더 캐시의 메모리 예산(`cache.ts`의 `trim`, 따로 두지 않음)이 넘치면 오래 안 쓴 것부터 놓아 다음에 다시 올림 | 엔진 `core/lut.ts` `MAX_LUT_3D`, `layers/lut/` |
  | 메모리와 스크래치 디스크 | 포토샵: RAM의 70%(설정) + 스크래치 디스크 | **정함**(사용자, 2026-10-24: "포토샵처럼 RAM 70% + 디스크", RT-126). 전에는 예산이 둘이었음: 렌더 캐시는 8비트 때의 `min(1 GB, max(192 MB, GB × 128 MB))`(24 MP float 그림 두 장, 100 MP 하나(1.6 GB)는 혼자 넘음)이고, GPU 풀은 그 밖에 1 GiB를 따로 두고 비우지 않음. 이제 **예산 하나**: 기기 RAM의 70%(`memory-budget.ts`의 `memoryBudgetOf`, 비율은 설정 `toollyst:memory-percent`, 기본 70, 화면은 설정을 만들 때)에 렌더 캐시의 픽셀, GPU 풀(`gpu/picture.ts`, 따로 둔 상한 없음), GPU 표(`gpu/asset-tables.ts`)가 함께 들어감(`cache.ts`의 `trim`). 모델이 보는 8비트 사본(`gpu/model-input.ts`)은 셈에 넣지 않는 대신 쥐지 않음: 한 번의 계산에만 만들고 닫음(RT-155, §5 P4). 넘치면 풀 → 표 → 풀어 둔 에셋 → 오래 안 쓴 픽셀 순으로 비우고, 픽셀(원본의 디코드와 단계의 결과)은 버리지 않고 **스크래치 디스크**에 써 두었다가 필요하면 다시 읽음(다시 계산하지 않음). RAM은 플랫폼의 `Machine.memory`(desktop은 main의 `os.totalmem()`을 다리로, 웹은 `navigator.deviceMemory`(브라우저가 8 GB로 막음), 모르면 전처럼 폰 2 GB·그 밖 8 GB로 봄). 스크래치는 앱의 폴더(`Machine.scratch`: 창의 private file system의 `scratch`, desktop은 Electron이 앱 데이터 폴더에 둠)를 에디터가 엔진에 넘기고, 렌더 워커가 sync access handle로 바로 씀(`render/scratch.ts`, IPC·복사 없음). 형식은 머리말·압축 없는 날 바이트 한 그림 한 파일(지금은 캐시가 쥔 8비트 RGBA, 캐시가 GPU 그림을 쥐면(P7) 32비트 float 그대로; 시험은 float를 비트까지 같게 돌려받음). 워커가 시작할 때와 사진을 닫을 때·단계가 바뀔 때 지우고, 사람의 파일의 사본이 아니라 캐시임. 크기는 빈 디스크에서 여유(4 GiB와 10% 중 큰 것)를 뺀 만큼(`roomOnDisk`, 플랫폼의 `Machine.freeDisk`: desktop은 데이터 폴더의 `statfs`, 웹은 저장소 추정의 quota − usage), 자리가 없거나 쓰기가 실패하면 전처럼 놓고 다시 계산. 이 Mac의 디스크로 384 MB(24 MP float 한 장) 쓰기 약 0.4초·읽기 약 0.17초(Node `fs`로 잰 날 디스크, 앱의 OPFS는 E2E에서 잴 것) | 엔진 `render/cache.ts`·`render/scratch.ts`·`render/memory-budget.ts`, 플랫폼 `Machine` |
  | 앱이 만든 픽셀(에셋: 병합·래스터화·도장, 선택 영역의 마스크·복사, 자동 정렬의 픽셀) | 포토샵: 문서의 비트 수 그대로(32비트 문서의 픽셀 레이어는 32비트 float) | **정함**(사용자, 2026-10-24, RT-129): **32비트 float TIFF, 무손실**. RGBA float(SampleFormat 3, 곱하지 않은 알파), 부동소수점 예측(Predictor 3) + Deflate(플랫폼의 `CompressionStream`), 256 × 256 타일, 4 GiB를 넘으면 BigTIFF. 모든 float이 비트까지 돌아옴(0–1 밖, −0, ∞, NaN의 payload: 숫자가 아니라 32비트 낱말로 옮김). 시험은 libtiff `tiffcp`(이 Mac에 있으면)와 우리 일반 TIFF 리더(`decodeTiffFloat`)가 같은 값을 읽는지 보고, macOS `sips`·`tiffinfo`도 염. 프로젝트 파일(.toollyst)에는 `.tif` 바이트 그대로(`assets/<id>.tif`, 파일 첫 바이트로 앎). 전에는 8비트 PNG였고, 예전 PNG 에셋은 옮기지 않음(내놓은 것이 없음). 바꾸기 전(P7까지)은 워커가 8비트 엔진의 바이트를 /255로 담고 읽을 때 반올림해 같은 바이트로 그림. 사람이 가져온 그림(이미지, SVG 안의 그림)은 아직 온 그대로. PSD·PSB의 16·32비트 레이어와 레이어 마스크는 이 형식의 에셋(P2, 2026-10-25: 작업 공간의 float, 32비트 레이어는 선형 빛에서 옮김, 파일의 프로필로 색 관리; 8비트 파일의 레이어는 전처럼 PNG). 잰 값(2026-10-24, Node 24의 같은 `CompressionStream`, 부하 평균 80–150의 이 Mac이라 CPU 시간으로 봄): 24 MP(6000 × 4000, 날 float 366 MiB) 한 장이 8비트에서 온 사진 같은 그림은 49.7 MiB(13.6%), 처음부터 float인 매끄러운 그림은 207 MiB(56.6%); 쓰기 CPU 약 10초(그중 Deflate 레벨 6이 약 85%, 예측 약 1초), 읽기 CPU 약 4초(풀기 약 2.6초, 예측 되돌리기 약 1.4초). 같은 데이터를 zlib 레벨 1로 하면 Deflate가 약 4분의 1. 브라우저의 `CompressionStream`은 레벨을 고를 수 없고 부른 스레드에서 zlib를 돌림. **정함**(사용자, 2026-10-24, RT-140: "형식은 그대로, 렌더 스레드는 비워 둠"): 쓰기·읽기는 **파일 워커**가 하고, **마스크는 한 채널**(선택 영역의 마스크 `areaFile`: 알파 하나의 float TIFF, SamplesPerPixel 1, BlackIsZero, ExtraSamples 없음, Predictor 3, Deflate; 리더는 1·4채널, 그릴 때는 검정 위의 그 알파 `rgbaBytesOf`라 전과 같은 알파). 아래 "파일 워커". | 엔진 `codecs/float-tiff.ts`, `render/bake.ts`·`render/assets.ts`·`render/files.ts`, `file-worker/`, 에디터 `shared/lib/pixel-file.ts`, `entities/photo/lib/project-format.ts` |
  | 되돌리기 | 1000단계(설정) | 고침: 1000. 단계마다 바뀐 부분만 새로 두고 나머지는 앞 단계와 나눠 씀(무거운 디자인 1000단계가 통째 사본 약 360 MB 대신 약 4.3 MB) | `editor`의 `entities/photo/model/store.ts` `UNDO_LIMIT`, `entities/photo/lib/share.ts` |
  | 대지 | 1000개 | 고침: 1000. 줄이 차면 다음 줄에 이어 놓음(전에는 한 줄이 찬 뒤 쪽마다 새 줄이라 수백 개에서 막힘) | 엔진 `layers/artboards/spec.ts` `MAX_ARTBOARDS`, `doc`의 `artboards.ts` |
  | 브러시 지름 | 1–5000 px | 고침: 짧은 변의 0.0001–500,000%(300,000 px 사진에서도 0.3 px, 1 px 사진에서도 5000 px). 저장한 값은 그대로 | 엔진 `core/stroke.ts` `STROKE_SIZE` |
  | 레이어 | 약 8000개(포토샵) | 고침: **일러스트레이터 수준, 30,000개**(사용자, 2026-10-23). 30,000개 문서가 열리고 레이어 스택·편집·저장이 바로 답함. SVG 읽기는 400개에서 30,000개로. 아래 "레이어 30,000개" | 엔진 `svg/import/read.ts` `MAX_SVG_ITEMS`, 시험 `doc`의 `test/scale.test.ts`, `editor`의 `test/entities/scale.test.ts`, `editor-beginner`의 `test/stack-rows.test.ts` |
  | 알파 채널(저장한 선택) | 53개 | 고침: 53(전에는 50) | `doc`의 `channels.ts` `MAX_CHANNELS`, 시험 `channels.test.ts` |
  | 블렌드 모드 | 27개(포토샵) | 27개(RT-135). 옛 엔진(캔버스)은 16개만 그리고 나머지 열하나(디졸브, 선형 번·닷지, 선명한·선형·핀 라이트, 하드 혼합, 빼기, 나누기, 어두운·밝은 색상)는 오류로 말함 | GPU 섞기 `render/gpu/blend.ts`, 식은 `core/blend-modes.ts` |
  | 다른 프로그램의 파일로 내보내기(PSD·PSB, 일러스트레이터, 라이트룸) | 그 프로그램이 담는 것 | 깊은 비트 PSD 쓰기(`codecs/psd-file.ts`)는 픽셀 레이어만, 8비트 PSD는 ag-psd. 30,000 px 넘는 8비트 PSD는 PSB로 못 씀 | **나중**(사용자, 2026-10-23: "포토샵과 대응하면 라이트룸·일러스트레이터도 다 대응해야 하니 그렇게 하지 말고, 우리 모델이 모든 기능을 다 담게 하고 나중에 내보내기만"). 지금은 우리 모델(.toollyst)이 모든 기능을 담는 것이 기준이고, 다른 프로그램의 파일은 바꾸기의 조건이 아님. 여는 것(PSD·PSB·TIFF·PNG·OpenEXR을 깊은 비트로, P2)은 그대로 둠 |
  | 손 브러시의 크기 막대 | 1–5000 px | 짧은 변의 1–40%(24 MP에서 40–1600 px) | `editor`의 `canvas-handles/model/brush.ts` `BRUSH_SIZE`. 막대는 비기너 편집기의 것이라 화면을 설계할 때(px나 로그 눈금) |
  | 보기 확대 | 12,800%(포토샵, 커뮤니티) | 고침: 12,800%(전에는 3,200%). ⌘+의 단계는 3,200 → 4,800 → 6,400 → 9,600 → 12,800% | `editor`의 `features/compare-view/lib/view.ts` `MAX_ZOOM` |
  | 블렌드(혼합) 단계 | 일러스트레이터: Specified Steps 1000(Adobe 블로그, 2017) | 고침: 1000(전에는 100). 넘게 물으면 줄이지 않고 편집을 거절함(에이전트 스키마도 1000). Smooth Color·거리 간격이 정하는 수는 1000까지. 일러스트레이터의 것과 같아 그대로(RT-139, 2026-10-25) | `doc`의 `blend.ts` `MAX_BLEND_STEPS`, `live-blend.ts` |
  | 사진 열기(파일을 풀 때) | 포토샵: PSB 한 변 300,000 px; 라이트룸: 긴 변 65,000 px, 512 MP | 캔버스 한도(한 변 16384 px, 268 MP; iPhone·iPad는 8192 px, 16.7 MP)로 줄여 엶(`fitScale`, 그 크기의 파일로 바꿈). **말함**(2026-10-25): 전에는 파일 열기(`openPhotoFiles`)만 toast였고 가져오기·PSD·프로젝트·작업 다시 열기·복제는 말 없이 줄였으며 에이전트는 듣지 못함. 이제 모든 열기(`createPhoto`)가 사람에게 toast(여러 장은 한 번), 에이전트는 `open_image`·`open_file`·`open_recent`·`import_photos`·`import_folder`의 `openedSmaller`, `get_photo`의 `openedSmaller`(원래 크기와 연 크기). 원래 크기로 여는 것은 타일(G11) | 엔진 `render/sources.ts` `decode`, `editor`의 `entities/photo/lib/opened-smaller.ts`·`create-photo.ts`, 시험 `editor`의 `test/entities/opened-smaller.test.ts`, `director-tools`의 `providers.test.ts` |
  | HEIC(Safari가 직접 푸는 것) | 위와 같음 | 기기의 캔버스 한도로 그려 JPEG로(`editableSize`). **말함**: 파일 열기는 전에도 말했고, 작업을 다시 열 때도 원래 크기를 지님(전에는 버림, `open-work.ts`의 `convertedFrom`) | `editor`의 `features/open-photo/lib/heic.ts`, `model/open-work.ts` |
  | SVG·PDF 쪽을 캔버스로 | 일러스트레이터: 약 2,270인치 | 이미 고침(main, 2026-10-25 확인): 제 크기, 한 변 MAX_CANVAS를 넘으면 그 크기로 열고 말함(`svgCanvas`의 `fitted`, 에이전트 `openedSmaller`). 4096 px 한도는 없어짐 | `editor`의 `features/open-photo/lib/svg-canvas.ts`, `model/open-svg.ts` |
  | 내보내기 한 변 | 65,000 px(라이트룸) | 16384 px(캔버스 한도). **말함**(2026-10-25): 설정은 요청 그대로 지님(한 변 300,000 px, 인치·cm·mm 300,000, 90,000 MP, 100,000%; 전에는 16384 px·1000·250 MP·400%에서 말 없이 자름, 에이전트 스키마도 250 MP·400%), 파일은 캔버스가 만드는 가장 큰 크기로 만들고 `exportSizing`의 `asked`가 요청한 크기를 말함: 사람에게 toast, 에이전트는 `export_photos`의 파일마다 `smaller`. 화면용 내보내기의 대지는 실제로 나온 크기에 비례(고침: 전에는 요청 배율로 커져 ×10에서 그림 밖으로 나감, `exportedBoards`). 타일로 넘는 것은 G11 | `doc`의 `export-settings.ts` `exportSizing`·`exportedBoards`, `editor`의 `features/download-image/lib/export-photos.ts`, 시험 `doc`의 `export-settings.test.ts`, `director-tools`의 `export-photos.test.ts` |
  | 용량 제한 내보내기 | 라이트룸: Limit File Size는 화질만 낮춤 | 사람이 고른 제한에 맞추려고 픽셀을 줄임(`shrink`, 화질 바닥 아래로 떨어뜨리는 것보다 깨끗함). **말함**: 파일 레이어의 안내("Shrunk to …")를 `renderStepsFiles`가 버렸음(내보내기에서 조용함). 이제 `exportedFile`·`export_photos`·`save_file`이 지니고 사람에게 toast, 에이전트는 `smaller`. 안내 글은 렌더 워커가 숫자를 넣어 만드는 영어(AGENTS.md의 "아직 영어로 남는 것") | 엔진 `render/encode.ts`, `editor`의 `entities/photo/lib/render-steps.ts`, `download-image/lib/save-for.ts`·`output.ts` |
  | 인쇄·책의 해상도 | 라이트룸: 요청한 ppi | 쪽 한 변이 16384 px를 넘으면 ppi를 낮춤(종이 크기는 그대로). **말함**: `printPageSize`의 `asked`, 쪽마다 `askedPpi`, 사람에게 toast, 에이전트는 print·book 결과의 `smaller`. 요청한 ppi 그대로는 쪽을 타일로 그려야 함(G11) | `doc`의 `print.ts`, `editor`의 `features/print-photos/lib/print.ts`·`book.ts`, 시험 `doc`의 `print.test.ts` |
  | PDF 쪽 크기 | PDF 1.6의 UserUnit: Acrobat은 약 15,000,000인치(확인 필요) | **고침**(2026-10-25): 200인치(14,400 pt)를 넘는 쪽은 UserUnit(쪽의 단위를 키움, PDF 1.6)으로 제 크기(전에는 14,400 pt로 말 없이 줄였고, 인쇄의 PDF는 그 한계를 넘는 쪽을 그대로 써 읽는 곳마다 달랐음). UserUnit을 모르는 리더는 작게 보이되 모두 보임. PDF/X(-4, -1a)는 UserUnit을 쓰지 않으므로 200인치로 그리고 **말함**(픽셀은 그대로; 사람에게 toast, 에이전트 `smaller`) | 엔진 `render/export/pdf-file.ts` `pageUnit`·`PdfFile.pageSpace`·`photoPageScale`, `pdf/vectors.ts`, `editor`의 `shared/lib/smaller.ts`, 시험 엔진 `test/pdf/pdf.test.ts` |
  | MP4·GIF(비디오 타임라인) | 포토샵 Render Video의 H.264: 4096 × 2304(H.264 레벨 5.1·5.2의 한계) | **고침**: GIF는 캔버스 한도까지 제 크기(GIF 형식은 65,535; 전에는 4096 px에서 말 없이 줄임). MP4는 크기에 맞는 H.264 레벨(6.2까지, 약 8K)과 VP9 레벨(6.2까지)을 기기의 인코더에 묻고, 받는 가장 큰 크기로 만들며 줄면 **말함**(전에는 레벨 5.1만 묻고 4096 px로 줄임; 사람에게 toast, 에이전트 `smaller`). 표준의 한계(35.6 MP, 한 변 약 16,800 px) 위는 코덱의 것 | `editor`의 `shared/lib/video-codecs.ts`·`video.ts`, `features/download-image/lib/timeline.ts`, 시험 `editor`의 `test/shared/video-codecs.test.ts` |
  | 슬라이드쇼 크기 | 라이트룸: 비디오 1080p | **고침**: 슬라이드 한 변 16384 px까지(전에는 3840에서 말 없이 줄임, 에이전트 스키마도). 비디오는 위의 MP4처럼 기기의 인코더가 받는 크기로, 줄면 말함 | `doc`의 `slideshow.ts`, `director-tools`의 `render/slideshow-photos.ts`, `editor`의 `features/print-photos/lib/slideshow.ts` |
  | 캔버스 크기·모두 나타내기·캔버스 늘리기 | 포토샵: PSB 한 변 300,000 px | 캔버스 한도 16384 px. **말함**: `resizeCanvas`·`revealAll`·`expandCanvas`의 결과에 `asked`(요청한 크기), 사람에게 toast(`runFeature`), 에이전트는 `canvas_size`의 `smaller`(Reveal All은 레이어가 닿는 곳에서 크기를 정해 스키마로 막을 수 없음). 타일(G11) | `doc`의 `artboards.ts`·`fit-canvas.ts`·`expand.ts`, 시험 `doc`의 `artboards.test.ts`·`fit-canvas.test.ts`, `director-tools`의 `providers.test.ts` |
  | 대지·캔버스·크기 바꾸기 레이어의 값 | 포토샵: PSB 한 변 300,000 px | 값의 범위가 16384(`MAX_ARTBOARD_SIDE`, `canvas`·`resize` 레이어 spec의 max). 에이전트 스키마와 사람의 입력이 먼저 막아 말하고, 저장된 값이 넘으면 범위로 맞춤. 캔버스 한도와 함께 타일(G11)에서 올림 | 엔진 `schema/index.ts`, `layers/canvas/spec.ts`, `layers/resize/spec.ts` |
  | PDF·.ai 열기 | 포토샵: 고른 쪽을 모두, 쪽마다 문서(helpx, Open PDF); 일러스트레이터: 모든 쪽(helpx, Import PDF) | 고침: 모든 쪽, 쪽마다 사진(전에는 20쪽). 한 쪽을 그려 열고 다음 쪽으로 가므로 긴 파일도 모든 쪽을 한꺼번에 쥐지 않음 | `editor`의 `features/open-photo/model/open-pdf.ts` `eachPdfPage`, 시험 `editor`의 `test/features/open-pdf.test.ts` |
  | 열 수 있는 파일 크기 | 포토샵: PSB 4 EB | 고침: 숫자 한계 없음. 기기 메모리의 70%(렌더 예산, RT-126)와 한 번 읽기(Node의 2 GB) 안이면 열고, 넘으면 이유를 말함(사람에게는 대화상자, 에이전트에게는 오류; 전에는 512 MB에서 말 없이 빠짐). 2 GB 넘는 파일은 나눠 읽어야 하므로 타일(G11) | desktop `electron/file-size.ts` `fileFits`, `open-files.ts`·`agent-files.ts`, 시험 `apps/desktop/test/file-size.test.ts` |
  | 사각형·원·방사형 영역의 가장 작은 크기 | 1 px | 고침: 가장 큰 캔버스의 1 px(1/16384), 전에는 그림의 1%(8100 px 캔버스에서 81 px) | 엔진 `core/geometry.ts` `clampRect`, `core/area.ts`, MCP 스키마(b62505fc) |
  | 영역 선택의 조각·다듬기 | 정해 둔 한계 없음 | 고침: 한계 없음(전에는 40조각·20번; 넘으면 그때까지를 한 조각으로 감쌌고 여덟 겹 넘게 감싸면 오래된 것이 말 없이 빠짐). 조각은 한 줄로 이어 붙음(400조각 시험). 감싸는 것은 이제 흐리게·반전한 선택만, 그 깊이도 한계 없음(RT-139, 2026-10-25; 전에는 8, 넘으면 가장 오래된 것이 말 없이 빠짐; 40겹 시험). 옮긴 선택(Transform Selection)의 행렬도 그대로 지님(전에는 ±10⁴로 자름: 89.99° 기울이기에 10배면 넘음) | 엔진 `core/area.ts`, `doc`의 `area.ts`·`live-mask.ts` |
  | 액션의 명령 | 포토샵: 정해 둔 한계 없음(커뮤니티) | 고침: 한계 없음(전에는 200, 넘으면 말 없이 자름). 기록은 되돌리기 1000단계 만큼까지 | `doc`의 `actions.ts` |
  | 스냅숏 | 정해 둔 한계 없음(라이트룸) | 한계 없음 | **정함**(사용자, 2026-10-24): 숫자 한계 없이 메모리·디스크만. 스냅숏은 다음 것과 다른 것만 지님(`doc`의 `snapshot.ts`), 5,000개에서 재어 봄 |
  | 프레임 애니메이션의 프레임 | 확인 필요 | 한계 없음 | **정함**(사용자, 2026-10-24): 숫자 한계 없이 메모리·디스크만(프레임의 바뀐 레이어 수도). 한 프레임의 편집은 다른 프레임을 복사하지 않음(엔진 `core/frames.ts`), 5,000개에서 재어 봄 |
  | 함수로 만드는 색 표(교정·색역 경고·프로필) | 계산 그대로 | 17³ 표를 삼선형으로(129³ 기준과 교정 14.7단계, 색역 경고는 계단 함수를 번짐, 프로필은 안에서 바이트로 반올림) | **정함**(사용자, 2026-10-23: 변환의 성질대로 나눔). 프로필(매끄러운 식): GPU가 픽셀마다 `lookOf` 그대로(진짜 Mac GPU에서 `lookOf`와 0.005단계), 8비트 표도 바이트 반올림 없이 함수의 float(`profileTable`). 교정(반복 계산으로 정한 변환): 결정은 65³ 표를 GPU에서 만들어 사면체로 읽기였으나, 재 보니 표로는 문턱을 못 넘음(무작위 색 16,384개에서 65³ 사면체 3.30·삼선형 3.75단계, 129³ 삼선형 1.97단계; 꺾이는 곳은 인쇄기 프로파일의 17³ Lab 표·11⁴ 표의 칸 경계와 색역 자르기). 잉크를 푸는 반복(`ink.ts`의 `solveCmy`)은 보기 때가 아니라 인쇄기 프로파일을 만들 때 한 번(설정마다, 워커의 CPU) 표에 굽히므로, 보기는 프로파일의 표를 읽는 정해진 단계뿐입니다. 그래서 그 단계를 프로그램으로 적어(`color/program.ts`의 `colorProgram`: 곡선·행렬·다선형 색 표·Lab 부호·의도의 비례, `colorTransform`과 같은 단계) GPU가 픽셀마다 돌림(`render/gpu/color-program.ts`): 정확한 교정과 최대 0.002·p99 0.0004단계(Mac GPU). 프로그램은 설정(에셋 id = 정리한 설정의 해시, `colorKey`와 같은 뜻)마다 `assetTable`로 한 번 올림. 24 MP 한 번에 119 ms(부하 150–400의 이 Mac; 같은 때 65³ 표 읽기 17 ms) — 표 대신 픽셀마다: **정함**(사용자, 2026-10-23, 잰 값을 보고 "픽셀마다 정확하게"). 색역 경고(계단 함수): 거리(ΔE)도 픽셀마다 정확히 계산하고 `GAMUT_LIMIT`는 픽셀마다(표를 보간하지 않음): 한계 ±0.01 ΔE 밖에서 틀린 픽셀 0(Mac GPU, 16,384색). 8비트 쪽은 그대로(17³ 표, 이제 워커가 설정에서 만듦). **sRGB 밖의 입력**(RT-123, 2026-10-23): 교정과 경고는 픽셀을 0–1로 자르지 않고 그대로 인쇄기로 보냄(`colorProgram`의 `fromWorkingSpace`: 작업 공간의 확장 sRGB 곡선 `extendedCurve` 그대로, 0 아래는 거울, 1 위는 식을 이어서, 그다음 sRGB 행렬로 PCS XYZ). 인쇄기의 표 앞에서는 ICC CMM이 표 기반 프로파일에 하듯 그 표의 정의역에서 멈춤: PCS를 그 표의 Lab 부호 범위로, 색 표의 입력을 격자 안으로(lcms도 무한 입력은 행렬·곡선 단계만 통과시키고 표에서는 자름). 그래서 P3·ProPhoto 색과 하양보다 밝은 빛이 sRGB 가장자리 색으로 판정되지 않음(전에는 −0.3–1.3의 무작위 색에서 교정이 정확한 값과 124–139단계, 기본 인쇄기의 경고가 3,000색 중 165색을 틀림). 고친 뒤 Mac GPU에서 sRGB 밖의 색도 정확한 교정과 0.0023단계, 경고 틀림 0. 교정의 출력(인쇄된 색을 화면으로)은 정확한 변환(`colorTransform`)처럼 여전히 sRGB 안으로 돌아옴 | 엔진 `color/view.ts`·`color/program.ts`, `layers/lut/gpu.ts`, `adjust/profile.ts` |
  | 분할 영역(슬라이스) | 포토샵: 정해 둔 한계 없음(커뮤니티: Divide Slice가 한 번에 100–200개) | 고침: 한계 없음(전에는 100). 안내선으로 만들기가 100 × 100칸(10,000개)에서 칸 수에 비례 | `doc`의 `slices.ts`, 시험 `doc`의 `test/limits.test.ts` |
  | 화면용 내보내기의 크기(1x, 2x …) | 일러스트레이터: 정해 둔 한계 없음(배율의 최대도 적혀 있지 않음, 확인 필요) | 고침: 수는 한계 없음(전에는 10, 넘는 것은 말 없이 빠짐). 배율은 0.01–1000×(RT-139, 2026-10-25; 전에는 0.1–10, 넘으면 말 없이 맞춤): 내보내기 크기의 %(1–100,000%)가 닿는 만큼이고, 캔버스보다 크면 `exportSizing`이 말함. 분할 영역의 배율은 크기 바꾸기 레이어의 400%에 묶여 0.1–4(위의 "대지·캔버스·크기 바꾸기 레이어의 값", G11) | `doc`의 `export-settings.ts`·`slices.ts` |
  | 변수·데이터 세트 | 포토샵·일러스트레이터: 정해 둔 한계 없음(커뮤니티: 60만 값에서 메모리가 모자람) | 고침: 한계 없음(전에는 100·1000, 시트를 읽을 때 넘는 줄은 말 없이 빠짐). 20,000줄 시트가 줄 수에 비례. 글 변수의 값도 길이 한계 없음(전에는 10,000자에서 말 없이 자름, RT-152) | `doc`의 `variables.ts` |
  | 인쇄의 쪽·칸 | 라이트룸: 사진만큼 쪽을 더하고, 칸은 "원하는 만큼"(helpx, Print module layouts); 격자의 행·열 최대는 적혀 있지 않음(확인 필요) | 고침: 한계 없음(전에는 200쪽·100칸, 넘는 사진은 말 없이 빠짐). 격자의 행·열도 한계 없음(RT-139, 2026-10-25; 전에는 20 × 20, 넘으면 말 없이 맞춤; 40 × 30 = 1,200칸 시험, 쪽에 들지 않으면 칸이 없음). 캡션·명판의 글도 길이 한계 없음(전에는 200자, RT-152) | `doc`의 `print.ts` |
  | 슬라이드 쇼의 슬라이드 | 라이트룸: 정해 둔 한계 없음 | 고침: 한계 없음(전에는 500, 넘는 사진은 말 없이 빠짐). 글 겹치기의 수와 제목·글의 길이도 한계 없음(전에는 9개·200자에서 말 없이 자름, RT-152) | `doc`의 `slideshow.ts` |
  | 웹 갤러리의 사진 | 라이트룸: 정해 둔 한계 없음(옛 Flash 갤러리만 설정); 격자의 열도 적혀 있지 않음(확인 필요) | 고침: 한계 없음(전에는 500). 열도 한계 없음(RT-139, 2026-10-25; 전에는 1–10). 제목·설명·캡션의 길이도 한계 없음(전에는 200·1000·200자, RT-152) | `doc`의 `web-gallery.ts`, `editor`의 `download-image/lib/web-gallery.ts` |
  | 책의 쪽 | 라이트룸: Blurb 프리미엄 240쪽, 스탠더드 440쪽(Adobe 직원, 커뮤니티) | 고침: 한계 없음(전에는 240). 우리 책은 파일(PDF·JPEG)이라 인쇄소의 한계가 없음. 쪽마다의 레이아웃 차례·쪽의 글·표지 제목도 한계 없음(전에는 레이아웃 50개 뒤로는 처음부터 되풀이, 글 2000자·제목 200자에서 말 없이 자름; 에이전트 스키마도 같이, RT-152) | `doc`의 `book.ts` |
  | 공유 라이브러리의 항목 | CC 라이브러리: 한 라이브러리에 10,000개(helpx, Creative Cloud Libraries) | 고침: 한계 없음(전에는 한 종류에 500, 넘는 것은 말 없이 빠짐). 10,000개 저장이 이름 찾기 Map으로 수에 비례 | `doc`의 `shared-library.ts` |
  | 사진의 키워드 | 라이트룸: 정해 둔 한계 없음 | 고침: 한계 없음(전에는 100, 에이전트 스키마도) | `doc`의 `library.ts`, `director-tools`의 `library.ts`·`recent.ts` |
  | 키워드 목록·동의어 | 라이트룸: 정해 둔 한계 없음(helpx; Windows 패널이 약 1600줄에서 그리지 못하는 버그) | 고침: 한계 없음(전에는 5000·20). 이름으로 찾기는 목록마다 색인(`keywordEntry`), 100,000개 목록 읽기·찾기가 수에 비례 | `doc`의 `keywords.ts` |
  | GPS 트랙 로그의 점 | 라이트룸: 50,000(넘으면 자르고 말함, 커뮤니티) | 고침: 한계 없음(전에는 200,000에서 말 없이 멈춤). 사진 자리는 이진 탐색 | `doc`의 `geotag.ts` |
  | 3D 펼치기(Expand Appearance)의 면 | 일러스트레이터: 정해 둔 한계 없음 | 고침: 한계 없음(전에는 1200, 넘으면 3D로 남음). 구도 펼침 | `doc`의 `live-effects.ts` |
  | 그라디언트의 색 | 포토샵: 정해 둔 한계 없음; 일러스트레이터: 256까지 그림(서드파티 문서) | 고침: 한계 없음(전에는 사이 14개, SVG에서 넘는 것은 빠짐). GPU는 픽셀마다 정지점을 이진 탐색(`paint_at`) | 엔진 `core/paint-geometry.ts`, `render/gpu/style-masks.ts`, `svg/import/read.ts` |
  | 모양새(Appearance)의 칠·획 | 일러스트레이터: 정해 둔 한계 없음 | 고침: 한계 없음(전에는 20) | 엔진 `core/appearance.ts`, `doc`의 `list-change.ts` |
  | 라이브 효과 | 일러스트레이터: 정해 둔 한계 없음; Transform 효과의 복사본도 적혀 있지 않음(확인 필요) | 고침: 한계 없음(전에는 16). Transform 효과의 복사본도 한계 없음(RT-139, 2026-10-25; 전에는 0–50). 여러 개 겹치면 조각이 곱으로 늘어남(일러스트레이터도 같음) | 엔진 `core/vector-effects.ts` |
  | 인스턴스의 덮어쓰기 | (원본의 부분 수) | 고침: 한계 없음(전에는 64부분·한 부분 64값·20,000자) | 엔진 `core/instance-overrides.ts` |
  | 그래프 데이터 | 일러스트레이터: 정해 둔 한계 없음(helpx는 소수 자리·열 폭만) | 고침: 한계 없음(전에는 100행·24계열, 말 없이 자름; 값의 글도 8,000자, 계열 색 400자에서 말 없이 잘렸음: RT-150). 긴 시트도 호출 스택에 펼치지 않음. 같은 까닭으로 SVG 필터의 글(20,000자), 글자의 탭 정지(400자)·가변 글꼴의 축(200자)도 한계 없음 | 엔진 `core/graph-data.ts`, `layers/graph/spec.ts`·`svg-filter/spec.ts`·`text/spec.ts` |
  | 그라디언트 메시의 선 | 일러스트레이터: 정해 둔 한계 없음(helpx) | 고침: 한계 없음(전에는 16 × 16). 그리는 삼각형은 정점 400,000 안에서 칸마다 덜 자르고, 칸이 그보다 많으면 칸마다 두 삼각형. 에이전트의 `path_ops` `mesh`가 따로 막던 2–16도 없앰(RT-139, 2026-10-25; 2 이상은 면의 모양이라 남음) | 엔진 `core/gradient-mesh.ts`, `doc`의 `gradient-mesh.ts`, `director-tools`의 `vectors.ts` |
  | 사각형·극좌표 격자 도구의 나눔과 살 | 일러스트레이터: 나눔 0–999 | 고침(RT-139, 2026-10-25): 한계 없음(전에는 엔진과 에이전트의 `paint` `lines`가 200; 999 × 1200 격자와 999고리·500살 극좌표 격자를 Vitest가 봄). 나선의 4분의 1 회전 2–1000은 일러스트레이터의 최대와 같아 그대로 | 엔진 `core/line-tools.ts`, `director-tools`의 `add.ts` |
  | 격자로 나누기(Split Into Grid)의 행·열 | 일러스트레이터: 공식 한계를 찾지 못함 | 고침(RT-139, 2026-10-25): 한계 없음(전에는 50 × 50, `MOST_GRID_CELLS`, 넘으면 말 없이 50으로). 100 × 100(10,000개)을 Vitest가 봄 | `doc`의 `path-menu.ts`, `director-tools`의 `vectors.ts` |
  | 새 안내선 레이아웃의 열·행, 격자의 세분 | 포토샵: 공식 한계를 찾지 못함 | 고침(RT-139, 2026-10-25): 한계 없음. 문서(`layoutGuides`·`setGrid`)는 원래 자르지 않았고 에이전트의 `guides`만 100에서 거절했음 | `doc`의 `guides.ts`, `director-tools`의 `guides.ts` |
  | 워프 메시의 점 | 포토샵: 사용자 격자 50 × 50(Julieanne Kost), 분할선은 한계 없음; 일러스트레이터 엔벨로프 약 50 × 50 | 고침: 한계 없음(전에는 8 × 8). 그리는 격자는 메시 한 칸에 두 칸, 한 변 16–512칸(`warpCells`) | 엔진 `core/placement.ts` |
  | 글자의 스타일 구간 | 포토샵·일러스트레이터: 정해 둔 한계 없음 | 고침: 한계 없음(전에는 200구간, 글의 10,000자까지만). 겹치지 않는 구간은 수에 비례 | 엔진 `core/text-runs.ts` |
  | 이어진 글상자 | 일러스트레이터: 정해 둔 한계 없음 | 고침: 한계 없음(전에는 20) | 엔진 `layers/text/spec.ts`, `doc`의 `text-flow.ts` |
  | 심볼 인스턴스 | 일러스트레이터: 정해 둔 한계 없음 | 고침: 한계 없음(전에는 1000, 스프레이도) | 엔진 `core/symbols.ts` |
  | 폭 점(Width tool) | 일러스트레이터: 정해 둔 한계 없음 | 고침: 한계 없음(전에는 32) | 엔진 `core/variable-stroke.ts` |
  | 라이브 페인트의 색 | 일러스트레이터: 정해 둔 한계 없음 | 고침: 한계 없음(전에는 면·변 각 2000, 넘으면 오래된 것을 말 없이 버림) | 엔진 `core/live-paint.ts` |
  | 타임라인의 트랙·키·길이 | 포토샵: 정해 둔 한계 없음(커뮤니티) | 고침: 트랙·키 한계 없음(전에는 100·100), 길이 10시간(전에는 10분; 비디오 레이어의 길이와 같음) | 엔진 `core/timeline.ts` |
  | 반복(Repeat)의 복사본 | 일러스트레이터: 방사형 100(커뮤니티), 격자·대칭은 한계 없음 | 고침: 물은 것 모두(전에는 400에서 말 없이 자름). 방사형은 일러스트레이터와 같은 100. 격자의 행·열은 한계 없음(RT-139, 2026-10-25; 전에는 50 × 50, `MAX_COPIES` 지움; 200 × 120 = 24,000개 시험), 막대는 전처럼 50까지(`sliderMax`: 입력한 값은 막대 너머로 지님) | 엔진 `core/repeat.ts`, `layers/repeat/spec.ts` |
  | 경로의 점·하위 경로 | 일러스트레이터: 한 경로 32,000점(커뮤니티) | 고침: 한계 없음(전에는 하위 경로 1000개·모두 합쳐 16,000점, 넘는 것은 말 없이 빠짐). `doc`의 `pathFits`가 한계를 둘 한 곳이고 늘 맞음(그래서 `too-long` 문제는 이제 나지 않음). 이미지 추적이 색마다 잇는 경로는 1000개·16,000점에서 다음 경로로(빠지는 것 없음) | 엔진 `core/vector-path.ts`, `doc`의 `text-path.ts`·`trace.ts` |
  | 곡선의 점 | 포토샵: 조절점 14개(helpx, Curves) + 양 끝; 라이트룸 점 곡선 16 | 16(같음) | 엔진 `core/curve.ts` `MAX_CURVE_POINTS` |
  | 대칭 칠하기의 조각 | 포토샵: 방사형·만다라 12(튜토리얼) | 12(같음) | 엔진 `core/symmetry.ts` `MAX_SEGMENTS` |
  | 쌓기(시간 간격) | 라이트룸: 0초–1시간(helpx, Auto-Stack) | 1시간(같음) | `doc`의 `stacks.ts` `MAX_STACK_GAP` |
  | 사용자 정의 점선 | 일러스트레이터: 점선·간격 3쌍 | 3쌍(같음) | 엔진 `core/appearance.ts` `MAX_APPEARANCE_DASHES` |
  | IPTC 설명 | IIM 규격: Caption 2000바이트 | 2000자 | `doc`의 `library.ts` `MAX_CAPTION`. 라이트룸(XMP)은 한계가 없고 IIM은 바이트라, 파일에 쓸 때 맞춰 볼 것 |
  | MCP로 오가는 파일 | (프로토콜의 일) | 이미지 열기 16 MB(base64), 내보내기 20 MB, HTTP 본문 24 MB; 넘으면 말하고 `save`로 사람에게 저장하게 함. `.cube` 글 16 MB도 같은 전송의 한계 | `director-tools`의 `document/photos.ts`·`render/*`·`schema.ts`, `director-mcp-http`의 `server.ts` |
  | 에이전트 도구 한 번의 수·길이 | 포토샵·일러스트레이터·라이트룸: 사람이 한 번에 고르는 사진·점·항목에 정해 둔 한계 없음 | 고침(RT-139, 2026-10-25): 한계 없음. 전에는 도구의 입력이 따로 막았음: 내보내기 사진 200·인쇄·책·슬라이드 쇼·웹 갤러리 500, 분할 영역 id 100·크기 10, 공유 라이브러리 항목 500, 카운트 점 1000, 찾기의 낱말 200(한 낱말 100자)·찾을 글 200자·바꿀 글 2000자, 사람의 얼굴·사진 500, 칠하기 획·경로 따라 id 100, 유동화 획 50, 퍼펫 핀 32, 색상 범위 색 16, 색 샘플러 10, 슬라이드 글 겹치기 9, 책의 쪽 글 240, 인쇄 칸 100, 영역의 조각 40·바꾸기 20, 필터의 키워드·사람 20, 탭 정지 400자, 스크립트 50,000자, GPX 20 MB, 사진 가져오기 20장, `list_recent` 50개, 액션의 되돌리기 단계 200(이제 되돌리기 1000단계가 정함), 격자 도구의 나눔·살 200, 격자로 나누기 50, 안내선 레이아웃의 열·행과 격자 세분 100, 그라디언트 메시 16(아래 행들), 그 밖의 작업·사진 id 100–5000, 아무도 자르지 않는 이름(새 캔버스·레이어 묶기·채널·구성·파일 이름). 남은 것은 편집기가 자르는 것과 같은 것뿐이고 `test/no-caps.test.ts`가 그 목록을 지킴(다른 한계가 생기면 실패): 문서가 자르는 글(키워드·제목·제작자·저작권 200, 캡션 2000, 내보내기 이름 틀 200·워터마크 120·접미사 40, 글꼴 이름 200). 이름은 이제 한계 없음(아래 "이름의 길이"). 결과를 줄이는 것은 한계가 아니라 토큰이라 남기고 늘 줄인 만큼 말함: `check`의 발견 12개(`more`)와 헤일로·이음매·질감 손실 종류마다 가장 큰 셋(전에는 나머지를 말 없이 버림, 이제 `moreAreas`), `run`의 값 8000자·줄 40·바뀐 것 40, `help`의 찾기 30·주제 4, 글꼴 40, 찾은 글 100 | `director-tools`의 입력 스키마, `check/quality.ts`, 시험 `test/no-caps.test.ts` |
  | 한 레이어의 브러시 획·획의 점 | 포토샵: 픽셀이라 한계 없음 | **정함**(사용자, 2026-10-25), 고침: 한계 없음(전에는 300획, 넘으면 가장 오래된 것을 말 없이 버림·한 획 4,000점, 넘는 점은 빠짐; 경로를 따라 칠하기도 4,000점에서 멈춤). 획은 값으로 남아 언제든 고칠 수 있고, 렌더 워커가 앞의 획이 그린 것을 캐시해 새 획만 그 위에 그림(n획에 n, 전에는 n²): 캐시의 키는 레이어의 다른 설정·크기, 획이 읽는 그림, 앞의 모든 획이라 앞의 획을 고치면 그 앞까지 그린 것에서 다시 그림. 레이어마다 그린 것과 그 하나 앞(마지막 획의 Undo)을 두고, 캐시는 70% 예산 안의 픽셀이라 모자라면 오래된 것부터 비우고(가장 최근 둘은 마지막) 비운 것은 획에서 다시 그림. 칠하기·브러시 마스크·리터치(복제·복구·닷지)·픽셀 유동화(필드)·칠한 영역, 두 엔진 모두(GPU는 `render/gpu/kept-strokes.ts`, 복사는 floats 그대로). 자로 잰 것(유동화, 1024칸 필드): 50번째 획 3.4 ms·1000번째 3.4 ms, 처음부터 그리면 81 ms·2.4초. 처음부터 그린 것과 비트까지 같음(테스트) | 엔진 `render/stroke-cache.ts`·`stroke-canvas.ts`·`gpu/kept-strokes.ts`, `layers/paint/keys.ts`, `core/stroke.ts`, `schema/index.ts`, `core/area.ts`, `doc`의 `stroke-path.ts` |
  | 경로 브러시(산포·아트·패턴)의 복사본 | 일러스트레이터: 한계 없음 | **정함**(사용자, 2026-10-25), 고침: 한계 없음(전에는 1000, 넘는 경로의 나머지는 그리지 않음). 경로 끝까지 모두 그림. 복사본·타일은 1 px보다 가깝게 두지 않음(산포는 전부터 같음; 더 가까우면 서로 겹쳐 더 보이는 것이 없음). 복사본마다 그림을 한 번 그림 | 엔진 `core/path-brushes.ts` |
  | 자유형 그라디언트의 점 | 일러스트레이터: 한계 없음 | **정함**(사용자, 2026-10-25): 한계 없음(전에는 32, 넘는 점은 말 없이 빠짐; 에이전트 스키마의 선 번호 0–31도 없앰). 점마다 모든 픽셀에 무게가 있어(0이 되지 않음) 점 × 픽셀 그대로이고, 점을 평평한 배열에 두고 줄마다 같은 것(점의 높이 차)을 한 번 셈: 그림은 바이트까지 같고(시험이 원래 식과 견줌) 3–10배 빠름(칠은 긴 변 256 px로 셈해 늘리므로 그 크기에서 256점 0.6–2초 → 0.07–0.25초, 부하 평균 110–160). 점이 500개를 넘으면(약 0.5초) 캔버스에 "Blending the gradient…". GPU 엔진(2026-10-25)은 256 격자 없이 출력 픽셀마다 float32로 셈(WGSL 패스 하나, 점과 선의 조각은 저장 버퍼에 몇 개든): 1 MP에서 32·256·1024점 4·8·23 ms, 24 MP에서 24·136·528 ms, 4096점 2.5초(옛 쪽 256 격자의 CPU는 9·36·143 ms; Chromium + Metal, M 시리즈). 점 × 픽셀이 2·10¹⁰(약 0.5초)를 넘으면 같은 알림. 색 입히기의 초점은 같은 점의 값(`FreeformPoint`)만 쓰고 이 칠은 쓰지 않음(제 가우스 식을 512 격자에서): 한계 없음 | 엔진 `core/freeform-gradient.ts` `freeformIsSlow`·`freeformAt`, `render/gpu/paint.ts` `freeformPicture`, `layers/radial-fill.ts` `sayIfFreeformSlow` |
  | 필드 흐림의 핀 | 포토샵: 한계 없음 | **정함**(사용자, 2026-10-25): 한계 없음(전에는 16, 넘는 핀은 말 없이 빠짐). 식은 그대로(핀마다 1/거리²라 무게가 0이 되지 않아 정확히 줄일 길이 없음), 줄마다 핀의 높이 차를 한 번 셈(잰 값은 전과 비슷: 1 MP에 128핀 0.2–0.9초, 부하 평균 110–160). 픽셀 × 핀이 3억(24 MP에 13핀)을 넘으면 캔버스에 "Blurring between the pins…". GPU는 핀을 저장 버퍼(표)로 받아 수에 한계 없음 | 엔진 `core/pins.ts`, `filters/blur-gallery.ts` `fieldMask`·`fieldIsSlow`, `layers/blur/gpu.ts` |
  | 이미지 추적 | 일러스트레이터: 풀 톤은 수십만 색(helpx) | **정함**(사용자, 2026-10-25): 원본 크기 그대로 추적(전에는 긴 변 1200 px 사본), 색은 2부터 한계 없음(전에는 32; 팔레트는 채널마다 5비트인 히스토그램의 색, 최대 32,768에서 고름), 모양·점의 한계 없음(전에는 모양 20,000개·점 48,000에서 "too detailed"로 거절, 그 문제는 지움). 같은 색의 모양은 전처럼 경로 하나에 하위 경로 1000·점 16,000씩 이어 붙이고 이제 모양 수에 비례함. 파일에서 못 읽은 것이 있으면 말함(`skipped`). **추적은 렌더 워커 밖의 추적 워커에서**(RT-139, 2026-10-25): 렌더 워커는 그림을 그려 바이트로 넘기기만 하고(`trace-picture`), 창이 그 바이트를 추적 워커(`trace-worker/`, 처음 쓸 때 띄움, VTracer를 CDN에서 불러옴)에 넘김. 그래서 몇 분짜리 추적 동안에도 다른 사진의 미리보기·계산이 기다리지 않음. 추적은 한 번에 하나(`render/tracer.ts`의 `Tracer`: 차례를 기다리는 것을 멈추면 그것만 빠짐). 오래 걸리면 진행이 오고(`progress`: "Finding the colors…", "Tracing the shapes…") 창이 400 ms 뒤 토스트로 보임. 에이전트의 답은 경로가 24개를 넘으면 목록 대신 경로 수와 색 수(get_photo가 읽음), 바뀐 것 목록(`added`)은 빼서 모양 수와 함께 자라지 않음. 잰 값(Node에서 같은 VTracer, 부하 평균 70–100; 팔레트 + 추적): 결이 고운 그림(채널마다 ±3) photo 프리셋 1200 × 900 1.4초, 2400 × 1800 7.3초, 4000 × 3000 21.7초. 결이 거친 그림(±10)의 logo 프리셋은 1200 × 900 14.5초, 2400 × 1800 137초(픽셀 4배에 시간 9배: VTracer의 색 묶기가 결과 함께 자람). 거친 사진은 먼저 매끄럽게 하는 것이 낫고, **추적은 멈출 수 있음**: 사람은 그 토스트의 Cancel, 에이전트는 그 호출의 `notifications/cancelled`(끊김은 취소가 아님). 멈추면 추적 워커를 끝내고(다음 추적이 다시 띄움) 아무것도 커밋하지 않으며 사람에게는 "The trace was stopped" 토스트, 사람이 멈춘 에이전트의 호출에는 "The trace was stopped in the window (Cancel); nothing was added.". 추적 워커가 실패하면(불러오기, 메모리) 그 이유를 말하고 다음 추적은 새 워커 | 엔진 `render/trace.ts`·`render/tracer.ts`·`trace-worker/`·`trace/settings.ts`, `doc`의 `trace.ts`, `director-tools`의 `document/vectors.ts`, `editor`의 `entities/photo/lib/ports.ts` |
  | 얼굴·몸·사람 찾기 | 포토샵: 한계 없음(Select People 예시는 4명) | **정함**(사용자, 2026-10-25): 한계 없음(전에는 얼굴 8·몸 8·사람 16, 넘는 것은 말 없이 빠짐). MediaPipe의 옵션은 정수 하나(기본 1, 상한은 적혀 있지 않음)라 한 번 볼 때 검출기가 낼 수 있는 만큼 물음: `numFaces` 896(BlazeFace short range의 앵커 수), `numPoses` 2254(포즈 검출기의 앵커 수). 작은 얼굴을 찾는 칸들에서 모은 얼굴도 자르지 않고, 사람 번호는 32비트 | 엔진 `model-worker/faces.ts`·`bodies.ts`, `selection/people.ts`, `core/area.ts` |
  | 글자 레이어의 글 | 일러스트레이터: 한계 없음 | **정함**(사용자, 2026-10-25): 한계 없음(전에는 20,000자에서 말 없이 자름; 값의 `maxLength`가 `Infinity`, 에이전트 스키마와 글 상자도 길이를 묻지 않음). 배치는 글자 수에 비례: 재는 일(글자 너비를 묻는 양)이 10배의 글자에 10.0배이고 시험이 지킴(시간이 아니라 일을 세어 바쁜 기계에서도 같음). 걸린 시간은 문단으로 나뉜 글 20,000자 5–25 ms·200,000자 0.1–0.4초, 한 문단 200,000자 약 1.2초(부하 평균 70–120) | 엔진 `layers/text/spec.ts`, 시험 `test/text/plan.test.ts` |
  | SVG·PDF 쪽을 열 때의 캔버스 | 일러스트레이터: 그 크기 그대로 | **정함**(사용자, 2026-10-25): 그 크기 그대로 엶(전에는 긴 변 4096 px로 줄임; 작은 것은 전처럼 긴 변 1000 px로 키워 벡터가 또렷하게). 캔버스가 아직 담는 것(한 변 16384 px, 268 MP: 위의 "문서 크기")보다 크면 타일(G11)이 올 때까지 가장 큰 캔버스로 맞춰 열고, 사람에게는 토스트로, 에이전트에게는 `openedSmaller`로 말함: 말 없이 줄이지 않음. 벡터는 모두 그대로 | `editor`의 `open-photo/lib/svg-canvas.ts`·`model/open-svg.ts`·`model/open-pdf.ts` |
  | 글자의 크기 | 포토샵 0.01–1296 pt, 일러스트레이터 0.1–1296 pt(널리 적힌 값, helpx 확인 필요): 해상도와 함께라 그림에 대해서는 끝이 없음 | 고침(RT-139, 2026-10-25): 글자 레이어는 짧은 변의 0.001%부터 한계 없음(전에는 1–40%; 300,000 px 변에서 3 px), 그래프·치수의 글자도 0.001%부터(전에는 1–15%·0.5–20%), 글자 구간의 크기는 레이어의 0.01%부터 한계 없음(전에는 10–1000%). 인쇄·책의 글은 포토샵의 0.01 pt부터 한계 없음(전에는 4–144 pt·표지 4–400 pt; 1296 pt는 100인치 쪽에 모자람), 슬라이드 쇼의 글은 슬라이드 높이의 0.001%부터(전에는 0.5–30%), 글 워터마크는 높이 한계 없음(전에는 1–40%, 에이전트가 100을 주면 말 없이 40). 그림 워터마크는 사진 폭의 1–100%(넘으면 더 보이는 것이 없어 남김, 에이전트는 거절). 막대는 전처럼(`sliderMin`·`sliderMax`: 1–40·1–15·0.5–20), 입력한 값은 막대 너머로 지님 | 엔진 `layers/text/spec.ts`·`graph/spec.ts`·`dimension/spec.ts`·`core/text-runs.ts`, `schema/index.ts`의 `sliderMax`, `doc`의 `print.ts` `LEAST_TYPE_SIZE`·`book.ts`·`slideshow.ts`·`export-settings.ts`, 시험 엔진·`doc`의 `limits.test.ts`, `director-tools`의 `no-caps.test.ts`·`export-photos.test.ts` |
  | 자간(트래킹) | 포토샵·일러스트레이터: −1000–10,000 (1/1000 em, 확인 필요) | 고침(RT-139, 2026-10-25): −100–1000%(전에는 −10–60%; PSD의 자간도 이제 그대로 읽음). 글자 레이어·글자 구간·인쇄·책·슬라이드 쇼의 글 모두. 막대는 전처럼 −10–60 | 엔진 `layers/text/spec.ts`·`core/text-runs.ts`, `doc`의 `print.ts` `LEAST_TRACKING`·`MOST_TRACKING`, `director-tools`의 `render/type-style.ts`·`schema.ts` |
  | 기울이기 | 포토샵·일러스트레이터: 90°에 못 미치는 각도까지(적힌 최대를 찾지 못함, 확인 필요) | 고침(RT-139, 2026-10-25): 상자와 선택 모두 ±89.99°(전에는 상자 80, 선택 85에서 아무것도 하지 않음; 0.1° 단위로 반올림하던 것도 0.01°). 90°는 납작해지므로 남김. 에이전트의 `reshape`·`select_area`의 transform도 같음(`MAX_SKEW`) | 엔진 `core/placement.ts` `MAX_SKEW`·`core/area-transform.ts`, `director-tools`의 `document/distort.ts`·`areas.ts` |
  | 이름의 길이 | 포토샵·일러스트레이터·라이트룸: 정해 둔 한계 없음(확인 필요) | 고침(RT-139, 2026-10-25): 한계 없음. 전에는 말 없이 자름: 레이어·분할 영역·변수·데이터 세트·카운트 그룹·스냅숏·사람·모음·액션 80, 대지·내보내기·현상·메타데이터 사전 설정 60, 사진·LUT 120(프로젝트 파일의 사진 이름도). `MAX_*_NAME`을 지우고 에이전트 스키마도 거절하지 않음. 이름을 보이는 곳(무대의 사진 이름·대지 이름, LUT, 홈 카드)은 `[overflow-wrap:anywhere]`로 줄을 바꿈. 레이어 스택의 행 이름은 한 줄(`whitespace-nowrap`)이라 아주 긴 이름은 행 밖으로 나감: 전부터(80자, PSD·레이어 묶기의 이름) 그랬고, 행을 설계할 때 정함 | `doc`의 `edits.ts`·`slices.ts`·`variables.ts`·`measure.ts`·`snapshot.ts`·`people.ts`·`library.ts`·`develop-presets.ts`·`metadata-presets.ts`, 엔진 `schema/index.ts`, `editor`의 `actions.ts`·`export-presets.ts`·`store.ts`·`project-format.ts`, 시험 `doc`·엔진의 `limits.test.ts`, `editor`의 `long-names.test.ts`·`actions-kept.test.ts`·`project-file.test.ts` |
  | 브러시 끝의 산포 수(Count, 이중 브러시의 Count) | 포토샵: 1–16 | 그대로 1–16(포토샵과 같음, RT-139에서 봄) | 엔진 `core/stroke.ts` |
  | 샘플의 만들기 기록(`making`) | (우리 것) | 고침(RT-139, 2026-10-25): 단계와 글 모두 그대로 읽음(전에는 200단계, 요청·AI의 말 400자에서 말 없이 자름). 파일 크기가 이미 정함 | `doc`의 `making.ts`, 시험 `making.test.ts` |
- **파일 워커**(RT-140, 앱이 만든 픽셀의 쓰기·읽기). 전에는 렌더 워커가 24 MP 한 장의 Deflate에 몇 초 붙잡혀 모든 사진의 미리보기·계산이 기다렸음(모델 워커가 있는 까닭과 같음):
  - 파일 워커(`packages/engine/src/file-worker`)는 코어 수 − 2개(1–8, `fileWorkerCount`). 처음 쓸 때 창이 띄우고 모델 워커와 같은 길로 포트를 하나씩 넘김(창의 `render/worker-pool.ts`의 `WorkerPool`, 렌더 워커의 `render/given-ports.ts`의 `GivenPorts`; 모델 워커도 이제 이 둘을 씀).
  - 그림은 타일 한 줄(256 행)씩 띠로 나눠 워커마다 돌아가며 맡김. 워커가 예측과 Deflate(읽기는 풀기와 예측 되돌리기)를 하고, 렌더 워커는 띠의 float를 넘기기만 하고(transfer, 복사 없음, 캔버스에서 띠마다 `getImageData`) 돌아온 타일로 파일을 묶음(`render/files.ts`의 `writePixelFile`·`readPixelFile`). 렌더 워커 쪽은 Deflate를 부르지 않음(시험).
  - 같은 입력이면 한 스레드의 `writeFloatTiff`와 바이트까지 같음(시험: RGBA와 마스크). 워커가 죽으면 물은 것이 실패하고 다음에 다시 띄움.
  - 잰 값(2026-10-24, Node 24 `worker_threads`에서 엔진의 같은 `serveFiles`, 스레드 8개, 부하 평균 65–100의 10코어 M1 Pro라 벽시계는 흔들림; `FILE_SPEED=1 pnpm --filter @photo/engine exec vitest run test/render/files-speed.test.ts`로 바로 돌림: turbo는 이름을 적지 않은 환경 변수를 넘기지 않아 `pnpm test`로는 늘 건너뜀). CPU는 프로세스 전체, "렌더 스레드"는 넘기고 묶는 쪽이 쓴 CPU:

    | 24 MP | 날 float | 파일 | 쓰기 CPU(한 스레드 → 풀) | 쓰기 벽시계 | 읽기 CPU | 읽기 벽시계 | 풀일 때 렌더 스레드(쓰기·읽기) |
    | --- | --- | --- | --- | --- | --- | --- | --- |
    | 사진 같은 그림, RGBA | 366 MiB | 37.9 MiB | 9.9 → 10.7초 | 41.0 → 18.6초(2.2배) | 4.0 → 4.2초 | 26.7 → 7.5초(3.6배) | 0.33·0.13초 |
    | 마스크, RGBA(전) | 366 MiB | 1.2 MiB | 3.2 → 3.2초 | 20.5 → 6.0초 | 3.7 → 2.6초 | 36.1 → 2.2초 | 0.24·0.09초 |
    | 마스크, 한 채널(이제) | 92 MiB | 0.6 MiB | 1.0 → 1.1초 | 5.9 → 1.0초(5.9배) | 0.75 → 0.97초 | 4.0 → 0.74초(5.4배) | 0.04·0.03초 |

  - 렌더 스레드가 붙잡히는 시간: 브라우저는 Deflate를 부른 스레드에서 돌리므로 전에는 그 일의 CPU 전체가 렌더 워커의 것(사진 쓰기 약 10초, 읽기 약 4초, 마스크 쓰기 약 3.2초)이었고, 이제 0.33·0.13·0.04초(약 30·30·80배 짧음). Node는 zlib를 libuv 스레드 풀에서 돌려 한 스레드 경로의 "이 스레드" CPU가 Deflate를 빼고 재지므로(사진 쓰기 1.9초), 브라우저의 값으로는 전체 CPU를 봄.
  - 벽시계는 CPU를 8로 나눈 만큼까지 줄어야 함(한가한 10코어에서 사진 쓰기 약 1.3초, 읽기 약 0.5초로 어림, 잰 값이 아님). 이 Mac은 다른 일로 코어가 차 있어 2–6배만 보임. 브라우저의 값은 E2E(`apps/web/test-e2e/engine/file-thread.spec.ts`)가 렌더 스레드가 비는지만 봄.
  - 마스크는 한 채널이라 날 크기 4분의 1, 파일 절반, 쓰기 CPU 3.2분의 1, 읽기 CPU 4.9분의 1.
  - 넣지 않은 선택지: CDN의 WASM Deflate(레벨 1)는 Deflate CPU를 약 4분의 1로(쓰기 CPU의 85%가 Deflate라 사진 쓰기 약 10초 → 약 3.6초 CPU, 8개로 나누면 벽시계 약 0.5초), 대신 무거운 코드를 CDN에서 받고 파일 바이트가 달라짐. **정함**(사용자, 2026-10-24): 지금 그대로(플랫폼의 Deflate + 파일 워커). G5의 속도를 잴 때 모자라면 그때 더함.
  - 창도 float TIFF를 풀거나 압축하지 않음(RT-143): 창이 읽는 마스크(선택 영역 재기 `measure.ts`, PSD의 채널; 경계 `areaBounds`는 렌더 워커가 마스크를 쓰며 잰 `AreaReport.bounds`)와 창이 만드는 에셋(`keep`)은 렌더 워커에 물어(`renderEngine.readPixelFile`·`writePixelFile`) 파일 워커가 풀고 묶은 바이트를 넘겨받음(`editor`의 `shared/lib/pixel-file.ts`). 자동 혼합의 마스크도 한 채널.
  - 사람의 파일도 창에서 풀지 않음(RT-143의 후속): 연 TIFF의 Deflate 스트립(16개씩 앞서 파일 워커에, 파일의 slice로 복사 없이)·ZIP과 프로젝트의 파일(`renderEngine.inflate`, 크기를 넘으면 멈춤)·CMYK PDF의 잉크(`renderEngine.deflate`), 렌더 워커가 한 스트림으로 묶던 PNG-8의 줄·벡터 PDF의 면(`deflateOnFiles`). 바이트는 전과 같음(`packages/engine/test/render/file-streams.test.ts`). 남은 것: PSD를 여는 ag-psd(CDN) 안의 inflate는 우리 코드 밖이라 창에서 돎, RAW 현상과 PNG 만들기, ZIP의 CRC와 선택 영역 재기(`areaMeasure`)는 창의 JS 고리(Deflate는 아님).
- 위 표의 "말 없이 버림·자름"은 한계를 올리는 것과 함께, 넘을 때 말 없이 버리지 않고 말하고 멈추게 고칩니다(레드팀 RT-98). 숫자는 Adobe 커뮤니티·교육 자료의 것이라 공식 문서를 찾는 대로 출처를 적습니다.
- RT-139(2026-10-24)에서 `MAX_*` 한계를 모두 이 표에 더했습니다. 출처가 "커뮤니티"·"튜토리얼"인 것은 Adobe가 적지 않은 동작이라, 공식 문서가 나오면 고칩니다(helpx는 이 기계에서 403이라 검색 결과의 발췌로 봄). "**물을 것**"은 올리는 데 성능 예산이 드는 것이었고, **정함**(사용자, 2026-10-25): 모두 한도 없음. 브러시 획은 앞의 획이 그린 것을 워커가 캐시해 새 획만 그리고(획은 값으로 남아 고칠 수 있음, 캐시는 70% 예산 안), 경로 브러시의 복사본·자유형 그라디언트의 점·필드 흐림의 핀은 한도 없이 느리면 진행을 말하고, 이미지 추적은 원본 크기에서 색·모양·점의 한도 없이, 얼굴·몸·사람·글자 수·SVG·PDF 쪽의 캔버스(그 크기 그대로, 16384 px를 넘으면 타일)도 한도 없음. 펜의 압력·기울기 표본도 그은 그대로 모두 남음(전에는 256개로 고르게 줄임; 일러스트레이터처럼, RT-158, `core/pen-data.ts`, 읽기는 반으로 나눠 찾음). 그 뒤 남았던 것(값의 범위, 이름의 길이, 영역 선택이 감싸는 깊이, 샘플 기록)도 정함(RT-139, 2026-10-25): 위의 "글자의 크기", "자간", "기울이기", "이름의 길이", "샘플의 만들기 기록" 행과 영역 선택·화면용 내보내기·인쇄·웹 갤러리·라이브 효과·반복 행. 한계 없는 값(`max: Infinity`)이나 넓힌 값은 막대가 전처럼 `sliderMin`–`sliderMax`이고 입력한 값은 그 너머로 지님. 포토샵과 같은 것은 그대로: 브러시 끝의 산포 수 1–16, 블렌드 단계 1000.
- **레이어 30,000개**(사용자, 2026-10-23: 일러스트레이터 수준). 편집 하나가 레이어 수에 비례하는 시간(O(n))보다 느리지 않게 고쳤습니다:
  - 엔진: `materialize`가 도구마다 한 번 만든 계획(기본값·정리한 레이어)을 다시 쓰고 요청이 정한 속성만 정리함. 레이어 스키마와 `getTool`을 기억함. `sameData`로 문서가 같은지 문자열로 만들지 않고 봄.
  - `doc`: 판의 단계를 먼저 두는 정리(`settle`)를 한 번 훑기로, `diffDocuments`의 옮긴 것 찾기(가장 긴 증가 부분 수열)를 n log n으로, 판으로 묶기·이름으로 고르기·유동화의 경로를 판의 사슬과 Map으로, 단계의 레이어(`stepLayers`)를 단계 값마다 기억해 `jobsOf`가 바뀐 단계만 새로 만듦.
  - 에디터: Undo의 나눠 쓰기(`share`)가 한 번 본 것을 다시 보지 않음, 워커의 단계 결과를 50 ms마다 한 번에 스토어에 넣음, 레이어 행의 썸네일을 한 번 훑기로(`rowThumbs`).
  - 레이어 스택: 화면 가까운 행만 그림(`@tanstack/react-virtual`, 고른 행은 늘 그림). 폰의 띠와 시트도 같음.
  - 시험: 30,000개에서 3,000개의 40배(바닥 25 ms) 안이면 통과. CPU 시간으로 재므로 기계가 바빠도 흔들리지 않고, O(n²)이면 약 100배라 실패함.
  - 잰 숫자(CPU ms, Apple M1 Pro 10코어 32 GB, 다른 작업으로 부하 평균 110–170일 때, 한 판에 모양 50개씩인 SVG; 고치기 전 → 고친 뒤):

    | 일 | 1,000 | 8,000 | 30,000 |
    | --- | --- | --- | --- |
    | SVG 읽기(`readSvg`) | 50 → 27 | 95 → 104 | 307 → 353 |
    | 레이어로 넣기(`importSvgLayers` + `settle`) | 56 → 25 | 139 → 64 | 1,744 → 241 |
    | 값 하나 바꾸기(편집 + `settle`) | 11 → 8 | 82 → 11 | 2,082 → 81 |
    | 옮기기 | 5 → 8 | 70 → 10 | 1,934 → 47 |
    | 복제 | 10 → 8 | 90 → 11 | 1,368 → 63 |
    | 200개를 판으로 묶기 | 18 → 5 | 78 → 17 | 1,369 → 103 |
    | 모두 판으로 묶기 | 30 → 8 | 228 → 37 | 3,896 → 122 |
    | `stepRows`·`groupSpan` | 1 → 2 | 8 → 3 | 12 → 21 |
    | `jobsOf` 처음 | 531 → 142 | 2,255 → 660 | 7,139 → 2,209 |
    | `jobsOf` 편집 뒤 | 362 → 2 | 2,024 → 23 | 7,071 → 55 |
    | `diffDocuments`(값·옮기기) | 10·5 → 4·4 | 130·117 → 16·25 | 1,429·1,373 → 118·127 |
    | 프로젝트 저장·열기(13.7 MB) | 348·22 → 49·13 | 2,144·135 → 188·120 | 8,203·585 → 719·160 |
    | 스토어 편집(커밋 + Undo 기록, 중앙값) | 33 → 7 | 360 → 57 | 2,287 → 258 |
    | 스토어 옮기기·Undo | 35·6 → 8·8 | 329·58 → 56·72 | 2,633·225 → 240·211 |

  - Undo 기록 20개를 둔 30,000개 문서: 문서 22.7 MB, 기록 27.7 MB(고치기 전과 같음: 바뀐 부분만 새로 둠).
  - 남은 것: 워커에 편집마다 작업 30,000개를 보냄(구조화 복제), 8비트 캔버스 엔진이 30,000개를 그리는 시간(GPU 엔진 G11에서), 사진을 닫을 때 Undo 기록 전체의 에셋을 훑음, 점 더하기 같은 경로 도구가 고른 것마다 문서를 훑음(O(k·n)), 경로 따라 획(`along`)은 100개·획 300개.
- 300,000 × 300,000 px 문서는 32비트로 약 1.4 TB라 메모리에 들어가지 않습니다. 그래서 포토샵의 스크래치 디스크처럼 타일을 디스크(앱 데이터 폴더)로 내보내고, 보이는 타일과 바뀐 타일만 GPU에서 계산합니다.

**색역: 넓게, 열 때 자르지 않습니다.**
- 작업 공간은 32비트의 extended sRGB입니다. sRGB 밖의 색은 음수나 1보다 큰 값으로 담기므로 P3·Adobe RGB·ProPhoto의 색이 그대로 남습니다.
- 파일은 브라우저 디코더의 sRGB 변환을 거치지 않습니다: 바이트를 그대로 읽고, 파일의 ICC로 작업 공간에 32비트로 옮깁니다.
- RAW는 넓은 색역(카메라 → ProPhoto 원색, 선형)으로 현상합니다.
- 화면은 디스플레이의 색역(P3)으로 보여 줍니다.

**벡터 정확도**
- 모양 합치기·패스파인더·윤곽선·오프셋이 깨지는 경우를 모은 시험을 둡니다: 접하는 모양, 겹치는 변, 아주 작은 모양, 아주 큰 좌표, 자기 교차.
- paper.js가 넘지 못하면 더 정확한 구현으로 바꿉니다: 서브 프로세스, 무거우면 Rust(§5의 P8과 같은 길).
- **지금(2026-10-23 잼)**: 시험 모음 `packages/engine/test/core/vector-accuracy.test.ts`는 87개입니다. 실제 연산을 paper.js 0.16.0으로 돌리고, 정답은 paper 없이 냅니다: 곡선 위의 정확한 넓이, 두 채우기 규칙의 스캔라인, 경로에서의 거리(둥근 오프셋·획). 넓이와 함께 조각·구멍 수, 안팎의 점, NaN 없음을 봅니다. **86개 통과, 1개 실패**(`it.fails`, 14초).
  - 통과:
    - 점·변으로 접하는 모양, 같은 모양, 겹친 변(다른 점에서 자른 같은 원도), 변을 나눈 안쪽 모양, y ≥ 16,400 px에서 한 직선 위에 겹친 변.
    - 0.01 px 모양과 구멍, 0.001 px 조각, 1e-5 rad 돌린 정사각형(포함-배제가 1e-6 안).
    - 300,000 px에서 대각으로 겹친 모양, 지름 200,000 px 원의 렌즈.
    - 8자, 오각별(nonzero), 두 번 도는 정사각형, 스스로 꼬인 곡선 하나, 원 50개(합치기·배타·나누기), 구멍과 복합 경로, 같은 쪽으로 감기는 Exclude의 조각.
    - 접하는 곡선(밖·안·직선, 1e-6 px 떨어짐, 1e-4 px 겹침).
    - 오프셋(날카로운·둥근·깎은 모서리, 안으로, 모양보다 크게, 별의 예각, Steiner 공식), 윤곽선(가운데·안·밖, 원보다 두꺼운 획, 스스로 지나는 선, 180° 되돌아가는 선의 모든 이음·끝).
    - 패스파인더 여섯(0.01 px 모양도), 셰이프 빌더(점 사이로 지나는 영역도), 칼(1 px 정사각형도), 단순화(직선 위의 점, 열린 호, 닫힌 360각형, 반지름 0.05 px 원), 매끄럽게.
  - **paper.js 0.16.0으로 올림**(사용자, 2026-10-23): 0.12.18을 패치해 쓰지 않고 0.16.0으로 올려, 앱이 jsDelivr의 공식 빌드를 그대로 불러옵니다. 0.16에서 고쳐진 것: 경계 상자가 닿기만 하는 변도 교차를 찾음(한 직선 위의 변, paper #1940·#1882), Exclude의 조각을 같은 쪽으로 감음(#2064), 같은 경로의 변 위에 놓인 변을 버리지 않음(두 번 도는 정사각형, 되돌아가는 선의 날카로운 이음). 엔진·`doc`·`director-tools`·웹 E2E가 0.16.0을 고정하고, desktop의 CSP(`SCRIPT_PACKAGES`)가 0.16.0을 허락합니다. 에디터의 CDN 주소(`cdn.ts`)도 0.16.0입니다.
  - 고친 것, 우리 코드(`core/path-ops.ts`, `core/stroke-outline.ts`):
    - 한 줄로 그린 오각별(경로 하나, even-odd)을 합치면 가운데가 채워졌습니다. paper가 자식 하나인 복합 경로를 그 자식으로 줄이면서 채우기 규칙을 잃었기 때문이라, 자식마다 규칙을 줍니다(`toPaper`).
    - 조각을 버리는 기준(`minArea`)이 0.5 px²(절대값)라 0.01 px 모양의 나누기·셰이프 빌더가 아무것도 내지 않고 1 px 정사각형이 칼로 잘리지 않았습니다. 이제 기본값은 부동소수 잡음이 만들 수 있는 조각(`noiseArea`: 가장 먼 좌표의 2⁻⁴⁰ 폭 × 경계 상자 둘레)입니다. 300,000 px 모양을 10⁻¹² rad 돌려 겹친 나누기의 잡음 조각(10⁻¹⁷ px² 아래)은 여전히 버립니다.
    - 셰이프 빌더의 합치기 획이 점이 놓인 영역만 합쳤습니다. 획의 선분이 영역의 변을 지나는 곳마다 사이를 물어, 지나는 모든 영역을 합칩니다(Shaper도 같음).
    - 스스로 꼬인 곡선 하나: paper는 닫힌 한 마디 고리로 바르게 돌려주는데 `fromPaper`가 두 마디 아래를 버렸습니다. 핸들이 있는 닫힌 한 점은 고리로 남기고(들어올 때 `toPaper`도), 핸들 없는 점은 버립니다.
    - 윤곽선: 정확히 180° 되돌아가는 곳의 둥근 이음이 반 바퀴를 안쪽으로 돌았습니다(1,079 → 1,000 px²). 되돌아갈 때는 가던 쪽으로 돌아 바깥을 덮습니다(`joint`).
    - 단순화: paper의 허용값은 거리의 제곱이라(0.5를 주면 0.71 px) 제곱해 넘기고, 0.01 px 바닥을 경로 크기의 백만분의 일로 바꿨습니다. 모서리 없는 닫힌 경로는 paper의 닫힌 맞춤(0.12·0.16 모두, 이음매에서 두 맞춤의 핸들이 만나 4.45 px 벗어남)을 쓰지 않고 첫 점에서 다시 첫 점까지 열린 경로로 맞춘 뒤 이음매를 매끄럽게 합니다.
  - 실패, paper.js 0.16: even-odd 오각별을 합치면 가운데 오각형 구멍이 있는 별 하나(0.12) 대신 꼭짓점에서 닿는 삼각형 다섯으로 돌려줍니다. 채움은 같지만 따로인 조각이라 나누기·고르기에서 다섯이 됩니다. 기준(별 하나, 구멍 하나)은 그대로 두고 `it.fails`로 남깁니다(기준을 결과에 맞춰 넓히지 않음). 일러스트레이터가 어느 꼴을 내는지 확인한 뒤, 점에서만 닿는 조각을 하나로 잇는 정리를 우리 코드에 둘지 정합니다.
  - 남은 것: 곡선 안의 뾰족점(cusp)에서 우리 윤곽선은 캔버스가 그리는 대로 그곳의 반원을 덮지 않습니다(캔버스·PDF는 경로를 가로지르는 펜으로 그림). 일러스트레이터의 Outline Stroke가 그곳을 둥글게 하는지는 보지 않았습니다. 엔진 E2E(G10의 둘째 시험)는 아직 없습니다.
  - 고를 것(사용자): 앞으로 paper.js가 넘지 못하는 경우가 나오면 그때 길을 고릅니다: 우리 코드에서 둘러 가기(지금처럼), Clipper2(다각형·정수 좌표, 결과가 곡선이 아님), Rust의 곡선 불리언(linesweeper, 다각형은 i_overlay; §5의 P8처럼 desktop은 서브 프로세스, 웹 시험 빌드는 WASM).

**성능 예산**
- video처럼 예산을 숫자로 정하고, 벤치가 회귀를 막습니다. 느린 길을 "나중에 최적화"로 두지 않습니다.
- P0에서 지금의 숫자를 잰 뒤 아래 제안을 사용자에게 확인받아 정합니다(이 Mac, M1 Pro 기준이고, 다른 기기는 비율로 둠).

  | 일 | 제안 예산 |
  | --- | --- |
  | 보정 슬라이더(24 MP, 보정 레이어 20개 위) | 프레임마다 16 ms 이하 |
  | 확대·이동 | 120 Hz 화면에서 8 ms 이하 |
  | 브러시 자국(지름 1000 px, 24 MP) | 화면까지 한 프레임(16 ms) 안 |
  | 24 MP JPEG 열기 | 첫 그림 300 ms, 원본 크기 1초 이하 |
  | 50 MP RAW 열기 | 2초 이하 |
  | 24 MP JPEG 내보내기 | 1초 이하 |
  | 쉬고 있을 때 앱 메모리 | 300 MB 이하 |

## 4. 품질 기준 (출시 문턱)

G1–G6, G8–G11은 자동 시험입니다. 고치기 전 코드에서 G1·G2·G4가 실패하는 것을 먼저 남깁니다(재현 먼저).

| | 기준 | 어떻게 재나 |
| --- | --- | --- |
| G1 | **띠 없음**: 16비트 그라디언트에 세게 보정한 체인(노출 −3 → +3, 가파른 곡선, 레벨, HSL, 색 보정, LUT, 그라디언트 맵)을 지나도, 매끈한 구간의 가장 큰 계단이 float64 기준 계산의 1.1배 이하, 기준과의 차이가 1/4096 이하 | 엔진 E2E(실제 워커와 GPU)와 셰이더 수식의 Vitest |
| G2 | **잘림 없음**: 노출 +3으로 하양을 넘긴 빛이 곡선으로 올렸다 내리기, 레벨의 감마 2 → 0.5, 흰 점을 내렸다 출력 흰 점으로 내리기, 채도 올렸다 내리기를 지나(그 사이 레이어는 모두 1을 넘는 값을 받음, RT-138) 노출 −3으로 돌아오면 원래 값으로 1/4096 안. 그리고 GPU가 계산하는 톤·색 레이어 28개 모두를, 하양을 넘는 빛·0 아래 값·sRGB 밖 색이 섞인 그림(HSL의 끝 most + least = 2도)에서 설정 몇 개씩: NaN·무한 없음, 모든 값을 올리는 설정이 하양을 넘은 값을 내리지 않음, 채널 순서를 지키는 설정이 색상을 보색 쪽으로 돌리지 않음, CPU에 같은 float 수식이 있는 레이어(adjust·calibration·equalize·hue·levels·point-color·selective-color·tone)는 GPU가 그것과 1/4096 안. 0–1 밖에서 레이어마다 고른 동작은 §7 "0–1 밖의 톤·색 레이어". 블렌드 모드는 포토샵의 32비트처럼 나눔(§7 "0–1 밖의 섞기", RT-121) | `engine/high-bit.spec.ts`(체인), `engine/gpu-parity.spec.ts`의 `bright-tones`(`render/bench-bright.ts`, 프로젝트 engine-gpu), 같은 수식의 Vitest(레이어마다, `test/adjust/past-white.ts`의 색 4,000개) |
| G3 | **바뀌지 않음**: 모든 레이어(`layerTools` 전부)가 8비트 입력과 기본값·대표 값에서 옛 엔진 결과와 1/255 안. 다르면 어느 쪽이 맞는지(포토샵의 수식) 하나씩 보고 목록으로 남김 | 레이어 목록을 도는 E2E 하나(새 레이어는 저절로 들어감): `engine/gpu-parity.spec.ts`(살아 있는 옛 엔진과). 옛 엔진을 지운 뒤에는 그 결과를 얼린 골든(`engine/gpu-golden.spec.ts`, 아래 "문턱 하네스")과 |
| G4 | **입출력 그대로**: 16비트 PNG·TIFF·PSD·OpenEXR과 RAW를 열고 16·32비트(PNG·TIFF·EXR)로 내보내면 그 정밀도 안에서 같음. 8비트 내보내기(JPEG·WebP·PNG 8·GIF)는 디더링해 띠가 생기지 않음 | 엔진 E2E(내보낸 파일을 우리 디코더로 다시 읽음), macOS `sips`로도 열림. `engine/high-bit.spec.ts`(P7까지 `test.fail`): 16비트 PNG·TIFF·PSD·OpenEXR(half) 열고 저장, RAW(LibRaw 대역의 16비트 램프)의 단계 수, 16비트 PNG·16·32비트 TIFF·16·32비트 OpenEXR 저장(출력 레이어의 `depth`, P6: 파일은 그 비트 수로 나오지만 8비트 엔진이 16비트 램프를 8비트로 열어 단계를 잃어 실패), 8비트 JPEG·WebP·PNG·PNG-8·GIF의 디더링. P6이 통과시키는 것(표시 없음): 8비트 램프를 `depth` 16·32와 Auto로 저장하면 그 비트 수의 파일이 모든 단계를 그대로(16비트는 b × 257, 32비트는 float32 반올림 안) 담고 `sips`가 그 비트 수로 읽음, PNG에 32를 물으면 16, OpenEXR은 Auto와 8을 물어도 16(half가 가장 적음; 8비트 단계를 1/4096 안으로), 에이전트 `export`의 `bits`(그 형식이 담으면 그 형식, 아니면 TIFF; JPEG를 저장하는 사진도 레이어에서 다시 그림). P2가 통과시키는 것: 32비트 float TIFF와 half·float OpenEXR이 열리고(전에는 못 엶) 8비트 엔진이 받는 단계가 그 파일을 만든 8비트 단계 그대로 |
| G5 | **더 빠름**: 어떤 레이어도 옛 엔진보다 느리지 않음. 숫자 예산(이 Mac에서 24 MP 보정 슬라이더가 프레임마다 16 ms 이하, 보정 레이어 20개 체인의 원본 크기 계산이 200 ms 이하)은 **제안이고 사용자가 아직 정하지 않음**(§3 성능 예산) | 레이어마다 재는 벤치(옛 엔진의 숫자는 P0에서 먼저 잼, 숫자는 이 문서에 남김) |
| G6 | **화면 그대로**: 무대·썸네일·비교 보기가 같게 보이고 깜빡이지 않음 | 화면 E2E 그대로 통과 |
| G7 | **사람의 판단**: 포토샵·라이트룸 책의 고비트 예제(RAW를 세게 현상, 하늘 그라디언트, 그림자 끌어올리기, 32비트 HDR 병합과 톤 매핑)를 사용자가 직접 해 보고 만족 | 사용자. 이것을 넘기 전에는 "됨"이라 하지 않음 |
| G9 | **색역 보존**: P3·Adobe RGB·ProPhoto 파일과 RAW의 sRGB 밖 색이 열고, 보정하고, 같은 색역으로 내보낸 뒤에도 남음(ΔE 1 이하) | 엔진 E2E(ICC가 든 시험 그림): `engine/wide-gamut.spec.ts`(P2·P7까지 `test.fail`). 코드로 만든 16비트 PNG(각 색역의 8비트 단계에 놓인 sRGB 밖 색 셋과 회색 하나, 엔진의 ICC 쓰기 `writeIcc`로 프로필을 넣음)를 열고, 노출 +1 → −1 두 레이어를 지나, 라이트룸 Export로 같은 색역에 저장해 우리 디코더로 다시 읽고 패치마다 ΔE76(CIELAB, D65) 1 이하. 시험 그림이 프로필을 지니고 색이 sRGB 밖인지는 따로 봄(표시 없음). RAW는 아직 없음 |
| G10 | **벡터 정확도**: 위의 깨지는 경우 모음이 모두 올바른 윤곽(넓이·점 수·위상)을 냄 | 엔진·`doc` Vitest와 엔진 E2E |
| G11 | **한계**: 300,000 px 한 변의 문서를 만들고 편집·저장(프로젝트 .toollyst)·다시 열기가 됨, 문서마다 포토샵의 한계 목록을 시험 하나씩 | 엔진 E2E(큰 문서는 빈 캔버스와 조각 편집으로). 첫걸음 `engine/large-document.spec.ts`(타일까지 `test.fail`): 20,000 × 600 빈 캔버스(텍스처 한 변 16384를 넘는 가장 작은 경우)에 도형·노출을 얹어 PNG로 그 크기 그대로 저장하고 먼 끝의 픽셀이 맞음, 프로젝트로 저장해 다시 열어도 그 크기, 20,000 px 넓이의 PNG가 줄지 않고 열림 |
| G8 | **버팀**: 장치를 잃어도 다시 그림, 메모리 예산(RAM의 70%, 렌더 캐시·GPU 풀·표를 함께, §3)을 넘는 큰 사진·많은 사진도 동작하고 넘친 픽셀은 스크래치 디스크에서 다시 계산 없이 같은 값으로 돌아옴, SwiftShader에서 같은 결과(1/4096 안) | 엔진 E2E(장치를 일부러 잃게 함, 예산을 작게 두고 여러 사진), 어댑터 둘로 같은 시험. `engine/gpu-device.spec.ts`: 렌더 워커의 장치를 시험 고리(`lose-device`)로 부순 뒤 GPU 레이어 몇이 새 장치에서 같은 값(0단계), 사진은 같은 16비트 파일·같은 레이어로 다시 그려지고 잃은 뒤의 편집과 되돌리기도 맞음(P7까지는 파이프라인이 GPU에 쥔 것이 없어 가볍게 지나감, P7부터 문턱), 프로젝트가 고른 어댑터에서 도는지. SwiftShader는 Playwright 프로젝트 `engine-gpu-swiftshader`(`--use-angle=metal` 없이, `pnpm test:e2e:swiftshader`, 시간은 `gpuSlowdown` 8배)가 `gpu-parity`·`gpu-device`를 돌림: 정확한 값과 견주는 시험이 같은 1/4096이라 두 어댑터가 서로 1/4096 안. Vitest(`test/render/cache-memory.test.ts`·`scratch.test.ts`·`memory-budget.test.ts`): 풀이 예산에 들고 가장 먼저 비워짐, 넘친 픽셀이 스크래치로 가서 비트까지 같게 돌아오고 다시 계산되지 않음, 예산은 주어진 RAM의 70%, 스크래치는 시작할 때와 사진을 닫을 때 비워짐. 예산을 넘는 파노라마·사진 합치기(`test/stack/spilled.test.ts`·`budget.test.ts`, `test/core/spill-plane.test.ts`, GPU는 `merge` 시험의 `spilled …`): 작업이 쥐는 것이 한도 안이고 타일이 디스크로 갔다 돌아와도 메모리에서 만든 것과 비트까지 같음 |

## 5. 단계

각 단계는 위 기준 중 해당하는 것을 통과해야 끝납니다. 단계마다 커밋하고, 단계 끝마다 `pnpm verify`와 웹·desktop E2E를 돌립니다. 이 일을 하는 동안 책 기능 채우기는 멈춥니다(새 레이어를 옛 엔진에 더하면 옮길 일만 늘어남).

1. **P0 재기와 시험 먼저**
   - 옛 엔진의 레이어마다 24 MP 속도와 §3 예산의 지금 숫자를 잽니다(G5의 기준선). 예산의 숫자를 사용자에게 확인받습니다.
   - 포토샵·일러스트레이터·라이트룸의 나머지 한계를 Adobe 문서로 확인해 §3에 더합니다.
   - G1·G2·G4의 시험을 만들고, 지금 코드에서 실패하는 것을 남깁니다.
   - E2E와 desktop에서 WebGPU를 켭니다: Playwright 플래그, Electron의 스위치, 어댑터 한도(`requiredLimits`).
2. **P1 바닥**: `render/gpu/`. 옛 파이프라인(`pipeline.ts`·`run.ts`·`previews.ts`·`frames.ts` …)을 GPU용으로 하나 더 만들지 않습니다(같은 일을 두 번 씀). 바꾸기 전에는 GPU의 **부품**만 만들고, 부품마다 옛 부품과 같은지 parity 시험으로 봅니다. 파이프라인은 P7에서 그 자리에서 `ImageBitmap`을 `Picture`로 바꿉니다.
   - 장치와 장치 잃음(`gpu/device.ts`), 텍스처 풀(`gpu/picture.ts`), 픽셀 패스(`gpu/pass.ts`): 됨.
   - 섞기(`gpu/blend.ts`): 됨. 캔버스가 아는 블렌드 모드 16개 × 불투명도 × 마스크 × 오버레이가 8비트와 1단계 안. 마스크를 거치는 경우는 8비트 쪽이 세 번 반올림해 최대 2.6단계 다르므로 8비트와는 3단계 안으로 보고, 포토샵의 27개 모두를 정확한 float 계산과 견줍니다(GPU가 쥔 입력 그대로, 0–1 밖의 입력에서도, 255/4096 안; `gpu-parity.spec.ts`). 옛 엔진에 없는 열하나(RT-135)는 정확한 값과만 견주고, 디졸브는 미리보기 크기(절반)에서도 원본 무늬를 줄인 것과 견줍니다(`exact dissolve … at half`). 0–1 밖의 규칙과 색조·채도·색상·광도는 §7의 "0–1 밖의 섞기"(RT-121).
   - 레이어 스타일(`gpu/style.ts`의 `styledPicture`): 됨. 그림자·광선(안·밖, 부드럽게·정밀, 범위, 그라디언트·지터, 노이즈), 획(안·가운데·밖, 색·그라디언트·패턴), 색·그라디언트(다섯 모양, 노이즈)·패턴 오버레이, 새틴, 경사와 엠보스(네 종류, 매끄럽게·끌, 윤곽·광택·부드럽게), 칠(Fill) 불투명도, 녹아웃, 밑과 섞는 블렌드를 `render/style.ts`와 같은 순서·규칙으로 float에서 합니다. 효과가 보이는 곳은 `style/effects.ts`·`style/bevel.ts`와 같은 계산이고(`gpu/style-masks.ts`), 함께 쓰는 부품을 새로 둡니다: 정확한 거리 변환(`gpu/distance.ts`, `distanceToShape`와 같은 Felzenszwalb), 아무 픽셀이나 읽는 패스(`gpu/gather.ts`), source-atop·destination-in·out(`gpu/composite.ts`), 그린 곳의 상자(`gpu/bounds.ts`). 재는 기준은 같은 단계를 CPU에서 float로 한 정확한 값(`render/style-exact.ts`, `style/`의 계산은 바이트와 float 모두 받음)이고, 효과 하나씩과 몇 가지를 함께 36가지에서 1/4096 안입니다(`gpu-parity.spec.ts`; Deno의 WebGPU(Metal)로 512 × 384에서 0.006단계, 1536 × 1024에서 0.04단계 안). 8비트는 한 번만 반올림하는 단색 오버레이에서만 1단계로 견주고 나머지는 숫자만 남깁니다. 반원(half-round) 윤곽은 0에서 기울기가 무한해 흐린 마스크의 끝에서 float 반올림(1e-7)도 키우므로(그림자 0.2단계, 매끄러운 엠보스 2–7단계) 이 기준에서 뺍니다.
   - 이웃 픽셀(P4 둘째 묶음과 함께): 픽셀 패스가 다른 그림을 어디서든(픽셀 사이도, `sample_at`) 읽고 다른 크기의 그림을 씀(`pass.ts`), 값 그대로의 박스 평균·블러(`blur.ts`), 가이드 필터(`guided.ts`), 틀 안·밖에만(`region.ts`), 모션·회전·줌의 번짐(`smear.ts`), 그림 전체의 합(`sum.ts`), 면적 평균 축소(`resample.ts`), Kuwahara(`kuwahara.ts`), 필터의 해시(`hash.ts`), 아직 GPU 패스가 없는 필터를 CPU에서 float로(`planes.ts`: 렌즈·경로 블러, 디블러). `bench.ts`의 `PARTS`에 smear·guided·shrink·kuwahara·region 비교.
   - P4 셋째 묶음(2026-10-23)과 함께 더한 부품: 줄마다 앞에서 뒤로 읽는 패스(`rows.ts`의 `runRowPass`: 바람·돌출의 줄), 해시의 비트(`hash.ts`의 `hash_bits`), 그라디언트·패턴의 칠(`paint.ts`의 `gradientPicture`·`patternPicture`: 그라디언트·패턴 레이어와 레이어 스타일의 오버레이·획이 같이 씀, 정확한 값은 `style-exact.ts`의 `exactGradient`·`exactPattern`), 순위 필터(`rank.ts`의 `rankPicture`: 81 × 81 창까지의 중앙값·최소·최대, 아래 줄), 그림의 일부를 읽고 쓰기(`picture.ts`의 `floatsOf(…, box)`·`withPart`·`copyInto`: 적목 현상의 영역, 닷지의 붓질 상자). 렌더러는 `GpuContext`의 `under`(아래 레이어들, 리터치의 All layers·라이트 랩)와 `asset`(에셋의 비트맵, 패턴)을 받습니다.
   - 순위 필터(`gpu/rank.ts`): 됨. 최소·최대는 가로 다음 세로로 나누고, 3 × 3 창은 픽셀마다 정확히 고르며, 큰 창은 옛 필터처럼 줄을 따라 미끄러지는 히스토그램을 두되 칸이 한 단계의 1/16입니다(값이 칸 단위면 순서 통계도 그 칸이라 정확한 값과 반 칸 안, 정수 단계의 그림에서는 정확; 0–1 밖의 값도 그 범위를 여러 번 훑어 셈). 정확한 순서 통계와 0.031단계 안, 옛 결과와 0단계(Deno 하네스, 반경 1·2·11.5·40, 미리보기 배율 0.37). 24 MP에서 반경 1 0.29초, 2 1.5초, 10 2.1초, 40 6.5초(하네스; 옛 쪽은 1500 × 1000에서 1.6–18초).
   - 블러(`gpu/blur.ts`): 됨. 미끄러지는 창의 합을 32.32 고정소수점 정수로 정확히 더하고 빼서, 큰 값을 지난 뒤의 작은 합도 정밀도를 지킵니다(정확한 값과 0.001단계 안, 24 MP에서 float 합과 같은 속도). float로 보정하는 합(Kahan)은 컴파일러가 식을 바꿔 지울 수 있어 쓰지 않습니다.
   - 레이어의 가리기와 섞기(정확한 float 값과 1/4096 안, `bench-parts.ts`·`exact.ts`, parity 부품 `placement`·`mix`·`mask`·`blend-if`·`decontaminate`): 됨.
     - 놓기(`gpu/resample.ts`의 `placedPicture`·`partOfPicture`·`mappedPicture`): `drawMesh`와 같은 그물(`distort.ts`의 `meshGrid`), 곱한 알파의 절반 크기 사슬, 삼각형마다의 단계(삼선형), 원근이 없는 확대는 바이큐빅(Catmull-Rom), 1픽셀 부드러운 가장자리. 삼각형마다 자기 지도와 변을 지녀 GPU의 꼭짓점 맞춤(1/256 px)이 픽셀이 읽는 곳을 바꾸지 않습니다(`gpu/mesh.ts`).
     - 마스크(`gpu/mask.ts`의 `gpuMaskOf`·`keepInsidePicture`): 모양(사각형·타원·경로·브러시·피사체·영역)은 같은 캔버스 코드(`maskShape`)로 그려 올리고, 선형 그라디언트·부드러운 가장자리·뒤집기·클리핑 레이어의 밝기·늘린 픽셀 마스크는 float로. 옛 코드에 마스크 밀도는 없습니다.
     - 섞기(`gpu/blend.ts`의 `mixedPictures`·`knockedOutPicture`), blend-if(`gpu/blend-if.ts`), 색 오염 제거(`gpu/decontaminate.ts`: 손 닿는 거리마다 흐리고 가장 넓은 것부터 깔아 가장 가까운 것이 남음).
   - 나가는 부품(2026-10-25, parity 부품 `copies`·`empty`·`frame`·`readout`, `bench-copies.ts`; 숫자는 Deno + wgpu/Metal 하네스의 512 × 384, 브라우저 숫자는 `gpu-parity.spec.ts`가 찍음): 됨.
     - 크기는 한 곳(`render/copy-sizes.ts`): 미리보기(긴 변 2560 px 넘으면 2048 px), 썸네일(176 px 안, 키우지 않음), 한 변에 맞춘 프레임, 에이전트가 재는 부분(가장자리를 정수 픽셀로). 옛 엔진(`previews.ts`·`encode.ts`·`frames.ts`)도 여기서 가져와 두 엔진의 사본 크기가 같습니다.
     - 작은 사본(`gpu/copies.ts`의 `scaledPicture`·`previewPicture`·`thumbnailPicture`, 매트 위 썸네일, 한 변에 맞춘 부분): 줄이면 칸의 정확한 평균(`shrinkPicture`: 가로 다음 세로, 부분(`box`)은 그 자리에서 시작하고 가장자리가 정수 픽셀이 아니어도 걸친 만큼 셈), 키우면 `mappedPicture`(바이큐빅). 시험은 같은 평균을 float로 한 값(`exact.ts`의 `exactShrunk`, 부분도)과 255/4096 안(`copies`의 `gpu …`, 브라우저에서 잼). 옛 쪽(캔버스의 축소)은 숫자만 남김.
     - **정함(2026-10-25, 가장 좋은 품질)**: 미리보기·썸네일·한 변에 맞춘 부분은 줄일 때 칸의 정확한 평균. 전의 `mappedPicture`는 절반 사슬을 삼선형으로 읽어 정확히 절반일 때만 칸의 평균이고(0.0004단계) 그 사이 배율에서는 더 흐려, 칸의 평균과 사진 같은 그림에서 35단계(단단한 가장자리), 24 MP 줄무늬에서 미리보기 최대 67·평균 9.4단계, 썸네일 최대 9.8·평균 0.29단계 달랐습니다. 24 MP에서 미리보기 173 ms가 59 ms로, 썸네일 110 ms가 53 ms로, 잡는 버퍼는 사슬의 512 MB가 중간 그림 131 MB로 줄어듭니다(하네스 숫자).
     - 판의 빈 그림(`gpu/empty.ts`의 `emptyPicture`): 풀에서 같은 크기의 텍스처를 받아(다른 그림을 담았던 것) 렌더 패스의 clear로 전부 지움. 투명, 또는 한 색(작업 공간 extended sRGB의 곧은 RGBA, 0–1 밖도). 정확히 0단계. 그림은 색 공간이 하나(작업 공간)라 색 공간 인자는 두지 않았습니다.
     - 화면의 프레임(`gpu/screen.ts`의 `screenFrameOf`): 워커의 OffscreenCanvas(WebGPU, `rgba8unorm`, premultiplied)에 그리고 `transferToImageBitmap`으로 넘김, CPU로 읽지 않음. 옛 `copyOf`처럼 `ImageBitmap`을 주므로 무대의 이중 버퍼는 그대로입니다. SDR이라 하양 위는 여기서만 자르고, 파일과 같은 문턱으로 premultiplied 값을 디더링해 화면에도 띠가 없습니다(불투명한 프레임은 8비트 파일의 바이트와 같음, 0단계). 정확한 값(자르고 곱한 것)과 1단계 안(하네스의 가짜 캔버스로 텍스처를 읽어 잼: 0.999). HDR(`toneMapping: 'extended'`, `rgba16float`, 디더 없음)은 `SCREEN_HDR` 뒤에 있고 꺼져 있음(P9).
     - 읽어 오기(`gpu/readout.ts`): 8비트는 GPU에서 디더링한 바이트(`ditheredLevelsOf`·`ditheredBitmapOf`, 읽는 바이트가 float의 4분의 1), 16·32비트는 float 그대로(`floatPictureOf`; 16비트 쓰기는 `sample16`으로 반올림, 디더 없음: 65536단계 모두 그대로 돌아옴, 0), 에이전트는 float(`measuredFloatsOf`: 제 픽셀이면 그대로라 하양 위·음수도 말함(2.19, −0.143 그대로), 한 변에 맞추면 `scaledPicture`; `check`·`sample`을 여기에 잇는 것은 P7), 썸네일 PNG(`thumbnailFileOf`).
     - 디더: R2 수열(`codecs/dither.ts`, 픽셀 자리에 묶인 ordered dither)을 32비트 정수로 계산해 GPU와 CPU가 같은 문턱(`ditherThreshold`, 위 12비트)이고, 단계도 정수로 냄(`ditherLevelOfBits`, RT-146): float의 비트에서 가수 × 255를 지수만큼 밀어 v·255를 2⁻¹² 단계로 반올림하고 문턱을 더한 정수부. 전에는 float 합 b + t가 t가 1에 가까우면 b + 1로 올라가, 아무도 고치지 않은 8비트 픽셀이 바뀜(6000 × 4000의 b = 200에서 183 px이 201). 이제 정확한 8비트 값은 모든 문턱에서 그대로이고(float로 7걸음 안이면 그 값), GPU와 `dither8`이 어떤 그림에서도 같은 바이트(곱하고 더하기를 합치는 GPU도). 띠의 숫자는 그대로(아래). 부분·타일만 디더링해도 전체에서의 바이트(`dither8`의 `origin`). 정확한 값과 1단계 안. CPU `dither8`은 24 MP에서 약 1.2초(전에는 약 0.8초: 정수 문턱과 float 반올림 때문, GPU가 내보내기를 맡는 P7 전까지 PSD 8비트만 씀).
     - 띠(`render/banding.ts`, 하늘 같은 16비트 램프: 4096 px에 13단계): 반올림(`levelsOf`)은 한 값이 322 px 이어지고 64 px 평균이 0.40단계(16 px 0.476) 벗어남. 디더링(GPU)은 64 px 평균 0.047단계(16 px 0.189), 한 값이 69 px 이어지는 것은 참값이 정수 단계에 놓인 곳뿐.
     - 24 MP(하네스): 디더링해 읽기 374 ms, float 읽기 3.3초(wgpu의 읽기라 브라우저에서 다시 잼).
   - 메모리 예산: 텍스처의 실제 바이트로 재고 오래 안 쓴 것부터 비움(`cache.ts`의 규칙 그대로). 예산은 하나이고 RAM의 70%, 넘친 픽셀은 스크래치 디스크로(§3의 메모리 줄, RT-126): 됨(지금 캐시가 쥔 8비트 비트맵과 GPU 풀·표). P7에서 캐시가 `Picture`를 쥐면 스크래치에 쓰고 읽는 코덱(`cache.ts`의 `PixelCodec`)만 `floatsOf`·`pictureOfFloats`로 바꿈.
3. **P2 들어오는 길**
   - 8비트 파일은 브라우저 디코드 → float로 올립니다.
   - 16비트 PNG(inflate는 `DecompressionStream`), TIFF 16·32, PSD 16·32는 직접 읽습니다.
   - RAW 현상(`developRaw`)은 GPU에서 선형 32비트로 합니다.
   - HEIC·AVIF의 10·12비트는 디코더가 내주는 만큼 받습니다.
   - 모든 파일은 ICC를 읽어 넓은 작업 공간으로 옮깁니다(G9). 화면은 디스플레이의 색역으로 보여 줍니다.
   - 큰 문서: 타일과 디스크로 내보내는 캐시, 300,000 px 한 변(G11).
   - 한 것(2026-10-25, 8비트 엔진이 있는 동안 할 수 있는 만큼):
     - 디코더가 모두 `FloatPicture`(RGBA float, 비트 수, 프로필·색 공간, 선형인지)를 냄: 16비트 PNG(`decodePngFloat`), TIFF 16·32 float(`decodeTiffFloat`, ICC로 색 관리; 전에는 프로필을 무시하고 16비트를 `>> 8`로 자름, 32비트 float TIFF는 열리지 않음), PSD·PSB 16·32의 레이어(ag-psd가 `Uint16Array`·선형 `Float32Array`로 읽음)와 합친 그림(엔진 `readPsdComposite`: ag-psd는 깊은 비트의 합친 그림에서 던지므로 `skipCompositeImageData`; 전에는 깊은 비트 PSD가 아예 열리지 않음), OpenEXR(`codecs/exr-read.ts`의 `decodeExr`, 새로: 한 부분 스캔라인, 압축 없음·RLE·ZIPS·ZIP, half·float, R·G·B·A 또는 Y, 이름 있는 층은 R·G·B가 있는 첫 층, 데이터 창, 곱한 알파를 풂, chromaticities → 색 공간). DWA·deep, UINT 색은 그 이름을 말하며 거절(PIZ·PXR24·B44·타일·여러 부분은 아래 둘째에서 더함).
     - Deflate는 창에서 풀지 않음: 렌더 워커의 `decode-picture`(`renderEngine.decodePicture`, `render/files.ts`의 `openedFileBytes`)가 파일 첫 바이트로 종류를 알고(`codecs/opened-file.ts`의 `openedKindOf`) 파일 워커로 풀어(`inflatedBytes`) 읽은 뒤, 작업 공간(확장 sRGB)으로 옮겨 8비트로 반올림(`engineBytesOf`). CMYK 등 float로 못 읽는 TIFF(`LowerPrecision`)만 예전 `decodeTiff`. 사진의 출력이 TIFF·OpenEXR이어서 그 파일을 렌더 워커가 다시 읽을 때도 같은 길(`render/sources.ts`의 `bitmapOfFile`).
     - **깊이는 사진이 지님, 픽셀은 원본이 지님**(가장 덜 바꾸는 길): 사진의 그림(`Photo.blob`)은 P7까지 브라우저가 읽는 8비트 PNG(위의 색 관리를 거친 것)이고, 원본의 비트 수는 `Photo.sourceBits`(16비트 PNG는 IHDR(`pngBits`), TIFF·OpenEXR·깊은 PSD는 디코더, RAW는 16)로 작업(`WorkRecord.bits`)·프로젝트(`bits`)·복제에 따라감. float 원본은 사본을 두지 않고 사람의 파일 참조(작업의 원본)가 지님: P7이 그것을 다시 float로 읽음. PSD의 깊은 레이어·마스크만은 앱이 만드는 에셋이라 지금 32비트 float TIFF로 둠(`renderEngine.writeFloatFile` → `pixelFileOfFloats`, §3 표; 8비트 엔진은 읽을 때 반올림).
     - 열기: `.exr`(`image/x-exr`)과 `.psb`를 파일 선택·드롭·붙여넣기·desktop File › Open·Finder(`electron-builder.yml`의 `fileAssociations`)·에이전트 `open_image`·`import_folder`가 엶.
     - 시험: Vitest `test/codecs/exr-read.test.ts`(우리 쓰기와 사양대로 만든 파일, macOS `sips`가 쓴 EXR), `opened-file.test.ts`, `deep-file.test.ts`(OpenEXR 16·32 왕복), `render/file-streams.test.ts`, `doc`의 `psd.test.ts`(깊은 레이어·마스크의 float), 에디터 `decoded-file.test.ts`·`psd-pictures.test.ts`. E2E `engine/high-bit.spec.ts`의 P2 줄(§4 G4).
   - 한 것(2026-10-25, 둘째):
     - **RAW를 float로 현상**: `core/raw-develop.ts`의 `developRawFloats`가 `developRaw`와 같은 현상(자동 노출·노출·화이트 밸런스·하이라이트 굴리기, 미리보기는 2 × 2 평균)을 반올림 없이 확장 sRGB의 RGBA float로 냄(바이트는 그림자의 카메라 단계 수천을 몇 개로 합침). 두 함수와 GPU가 같은 계획(`rawDevelopPlan`)을 읽고, 8비트 쪽의 바이트는 그대로(같은 연산 순서). GPU 렌더러 `layers/raw/gpu.ts`: 카메라의 16비트 값을 한 번 표로 올리고(`assetTable`: 장치마다, 에셋이 가면 놓고 메모리 예산 아래에서 비움) 슬라이더는 패스만 다시 돎(`raw develop`). 값이 GPU의 버퍼 한도(`maxStorageBufferBindingSize`)를 넘는 RAW는 CPU에서 `developRawFloats`로 현상해 그림으로 올림(새 한계 없음). 원본 크기에서는 CPU와 같은 카메라 픽셀을 읽고, 미리보기에서 비율이 2의 거듭제곱이 아니면 f32와 f64의 반올림 차이로 경계의 이웃 픽셀을 읽을 수 있음. 벤치(`render/bench-raw.ts`)가 만든 768 × 512 RAW로 G3 parity(8비트와 1단계)와 `exact-layers`(정확한 float와 1/4096, 세 설정 × 원본·절반)가 봄. 옛 쪽이 틀린 곳은 없어 `OLD_IS_WRONG`에 넣지 않았음. G3 골든(`goldens/g3/layers.json`)의 `raw`·`raw at half`는 카메라 데이터 없이 기록돼(오류) 이제 맞지 않으므로(`stale`) 다시 기록해야 함.
     - **깊은 PSD의 32비트 알파 채널**: `readPsdPlanes`가 32비트 그림 데이터를 읽음(원본·PackBits). 알파 채널과 투명도는 float 그대로(0–1 밖은 끝으로), 색은 포토샵의 선형 빛을 sRGB로 바꿔 8비트 파일의 바이트처럼.
     - **OpenEXR의 나머지**: 블록마다 OpenEXR이 압축 없이 두는 모양으로 풂(`codecs/exr-blocks.ts`): PIZ(값의 비트맵 → 웨이블릿 → 런 코드가 있는 허프만, `exr-piz.ts`; 14비트를 넘는 긴 코드, 2¹⁴ 넘는 값의 16비트 웨이블릿, float·UINT의 두 낱말), PXR24(float는 위 24비트, 차이를 zlib), B44·B44A(4 × 4 블록, B44A의 3바이트 평평한 블록, 지각적 선형 채널은 exp(v/8)로 담긴 것을 log로 되돌림, `exr-b44.ts`), RLE. 타일 파일(한 부분)은 원본 크기 단계(밉맵의 작은 단계는 건너뜀), 여러 부분 파일은 색(R·G·B, 없으면 Y)이 있는 첫 그림 부분을 읽고 나머지는 들어오지 않았다고 말함(`FloatPicture.skipped` → `OpenedBytes.skipped` → 에디터 `readPhotoFile`의 toast, 한국어 `locale-ko/src/editor-photo.ts`). deep 부분은 건너뛰고, deep만 있으면 거절. 시험: `test/codecs/exr-compressions.test.ts`(사양과 OpenEXR의 압축기대로 코드에서 만든 파일, `exr-files.ts`)가 샘플마다 같은지 보고, macOS의 리더(sips가 읽어 ZIP으로 다시 씀)와 PIZ(half, float + UINT, 타일)·PXR24(half)·B44(지각적 선형 포함)가 같음. macOS 리더는 PXR24의 float에서 픽셀마다 차이를 더하지 않고(half는 더함) B44A의 평평한 3바이트 블록과 B44로는 맞게 읽는 일부 블록을 0으로 읽어, 그 둘은 사양대로의 시험만 있음. 2 MP half RGB를 PIZ로 읽는 데 약 0.35초(ZIP 약 0.4초, Node).
   - 남은 것: HEIC·AVIF 10·12비트, ag-psd 안의 inflate는 창에서 돎(우리 코드 밖), OpenEXR의 DWAA·DWAB(손실 DCT 압축)와 deep 데이터, 색을 낮은 해상도로 둔 채널(서브샘플링), 큰 문서(G11). 열 때의 RAW 그림(`shared/lib/raw.ts`의 `developRaw`)은 P7까지 8비트 PNG(사진의 그림이 8비트라서); 레이어로 다시 현상할 때 GPU 엔진은 float. P7에서: 사진의 원본(참조한 파일)을 float로 다시 읽어 파이프라인에 올림(RAW는 `developRawFloats`), Auto(`SOURCE_BITS`)가 `Photo.sourceBits`를 읽음, 프로젝트 파일이 TIFF·OpenEXR 원본을 8비트 PNG 대신 그 바이트로 담음, 작업의 썸네일·에이전트의 픽셀(`pixelsForAgent`)이 TIFF·OpenEXR 출력도 읽음(지금은 `createImageBitmap`이라 썸네일 없음).
4. **P3 섞기의 바닥**
   - 블렌드 모드 전부, 불투명도, 마스크(페더·밀도·벡터·브러시), 클리핑, blend-if, 녹아웃, 레이어 스타일(그림자·광선·획·오버레이)을 옮깁니다.
5. **P4 픽셀 레이어**: 83종을 묶음으로 옮기고, 묶음마다 G3를 통과합니다.
   - 톤·색이 먼저입니다(G1·G2가 여기서 통과): adjust·tone·exposure·curve·levels·hue·balance·color-balance·color-grading·selective-color·channel-mixer·black-white·photo-filter·gradient-map·lut(파일의 격자 그대로 float32 표를 삼선형 보간, RT-97)·calibration·match·colorize·duotone·equalize·hdr-toning·presence·vignette·convert-profile.
   - 이어서 필터·블러·샤픈, 기하·리샘플(변형·원근·워프·유동화·렌즈 교정), 리터치(복제·힐·패치·닷지·번), 합성(스택·파노라마·이미지 적용), 모델을 쓰는 레이어 순입니다.
   - 기하·휘기 묶음(2026-10-23): crop·canvas·border·trim·resize·transform·perspective-crop·shear·distort·perspective-warp·wide-angle·lens-correction·liquify·puppet·displace·content-aware-scale·collage가 GPU 렌더러를 가짐. 새 부품은 셋입니다.
     - 자리 지도로 읽기(`gpu/remap.ts`의 `remappedPicture`): 출력 픽셀마다 읽을 자리. 가장자리는 투명(clear)·잡기(hold)·되풀이(wrap)이고, 곱한 알파로 쌍선형. 지도는 8비트 필터의 순수 함수가 그대로 만듭니다(`fieldMap`·`distortMap`·`shearCurve`·`straightening`·와이드 앵글과 원근 워프의 지도). 그래서 두 엔진이 같은 자리를 읽습니다.
     - 정수 픽셀에 놓기(`gpu/frame.ts`): 배경색 위, 클립 모양의 알파로(크롭·캔버스 크기·테두리·Contain).
     - 리사이즈의 필터(`gpu/resample-filter.ts`): `core/resample-filter.ts`와 같은 탭·절반 사슬·디테일 보존. 그 함수는 이제 바이트와 float를 모두 받습니다.
     - 변형의 기울이기와 콜라주의 칸은 이미 있는 `mappedPicture`(바이큐빅)로 그립니다.
     - `GpuContext`에 `photo(id)`(다른 열린 사진)와 `under`(아래 그림)가 생겼습니다. displace의 지도가 씁니다.
     - 같이 고친 것: `triangleLod`가 돌리기만 한 삼각형의 넓이 반올림을 줄인 것으로 보아, 이웃 삼각형과 다른 필터(쌍선형·바이큐빅)로 읽어 가운데에 1 px 이음매가 생겼습니다(5.7단계, `test/render/gpu-resample.test.ts`).
     - raw는 P2에서 GPU 렌더러를 가짐(위 P2의 "한 것"). framing·upscale은 아래 모델 묶음에서 옮김.
   - 셋째 묶음(2026-10-23, 숫자는 Deno + wgpu/Metal 하네스의 512 × 1024 parity 그림, 불투명·알파; 24 MP 시간도 하네스): fill(0), gradient·pattern(정확한 값과 0.001·0.015단계, 아래), clouds(0.51, 24 MP 32 ms, 섬유 60–180 ms), hue(정확한 값과, 아래; 20 ms), colorize(정확한 값과 0.005단계, 아래; 100–290 ms), convert-profile·point-color·filter(정확한 값과 0.0001·0.011·0.0001단계, 아래; 20–65 ms), deinterlace(0.5, 26–57 ms), ntsc(0.5, 21 ms), median(0, 위 순위 필터), stylize(엠보스·가장자리·바람·돌출 0.5, 솔라리즈·확산·타일·윤곽 0, 유화는 아래; 20–90 ms, 유화 0.4–1초, 돌출 1.4–1.7초), svg-filter(0.5, CPU 다리), lighting(0.5, 20–36 ms), lens-flare(0.58, 21–25 ms), dodge(정확한 값과 0.0002단계, 하네스는 붓 모양을 해석식으로 그려 붓 둘레의 계산만 봄), hdr-toning(0.58, 0.55–0.8초), red-eye(0.5, 반사광이 있는 동물 눈 0.89; 눈 영역만 CPU에서), light-wrap(0.5, 15–20 ms), cast-shadow(0.5, 16–19 ms).
   - 리터치·합성 묶음(2026-10-25; 숫자는 브라우저(Chromium, Metal) 하네스의 `parityPart`, 512 × 384, 정확한 값은 768 × 512와 반 크기): clone·heal·patch·apply-image·match·harmonize·match-grain·match-focus·stack·panorama가 GPU 렌더러를 가짐.
     - 새 부품은 둘입니다. 색 맞추기(`gpu/color-match.ts`: 색을 셀 면적 평균 사본(`countedLevels`, 긴 변 256 px까지, 0–255 단계)과 Lab 옮기기(`WGSL_MATCH`의 `matched_lab`·`matched`, `matchValues`)): 색 맞추기와 조화가 같은 통계와 같은 옮기기를 쓰는데 그것을 하는 부품이 없었습니다. 붓질마다 칠하는 판(`gpu/retouch.ts`의 `GpuRetouch`: 상자 읽기, 자리 지도로 읽기, 붓의 덮임, 칠하기·지우기): 닷지가 렌더러 안에서 하던 붓질을 복제·힐·패치가 같이 써야 했습니다.
     - 넓힌 부품: `shrinkPicture`가 그림의 일부(`area`, 픽셀 사이도)를 줄이고, `resample-filter.ts`의 `sizedPicture`는 옛 쪽 캔버스가 크기를 맞추는 자리에서 포토샵의 바이큐빅으로(같은 크기면 그 그림 그대로; 이미지 적용·초점 맞추기·그레인 맞추기·스택·파노라마), `picture.ts`의 `pictureOfLevels`는 0–255 단계의 float에서 그림을 만듭니다.
     - 풀이(스택의 정렬·노출 합성·초점 쌓기·중앙값, 파노라마의 특징점·자리·이음매·노출 맞춤·경계 휘기·가장자리 채우기, 힐의 포아송, 패치의 PatchMatch, 색 통계)는 CPU float 다리입니다: 옛 쪽과 같은 순수 함수가 바이트 대신 반올림하지 않은 단계(`LevelPixels`·`StitchPixels`)를 받고, 중간에 바이트로 반올림하지 않습니다. 같이 고친 것: 피라미드 섞기(`stack/merge.ts`의 `pyramidBlend`)가 0–1로 자르던 것을 입력의 범위로 둡니다(하양 위의 빛이 남음, 0–1 안의 입력은 그대로).
     - 정확한 값과(`exact-layers`, 같은 수식·붓질·풀이를 CPU에서 float로): 모든 경우 0단계, 원래 크기와 반 크기(apply-image 4, match 3, harmonize 3, match-grain 3, match-focus 2, clone 4, heal 3, patch 4, stack 6, panorama 5가지).
     - 옛 결과와(`composite`·`retouch`·`merge`): match-grain 0.79–0.82, match-focus 0.98–0.99, stack 같은 크기의 샷 0–0.5, panorama 같은 높이의 샷 0. 1단계를 넘는 곳(apply-image 4.35, match 2.68, harmonize 4.95, clone 1.43, heal 22.06, patch 10.92, 작은 샷의 stack 56·panorama 255)은 아래 §7.
     - 0–1 밖(`bench-bright.ts`의 그림): NaN·무한 0. apply-image·match·harmonize는 같은 수식을 float로 한 값과 0.03단계 안이고(float 엔진의 반올림이 결과를 정하는 색 0.074% 아래는 빼고 봄, §7), stack·panorama는 하양 위의 빛이 그대로 남고(가장 밝은 값 879–918단계, 입력의 3.6배) CPU의 같은 풀이와 0단계입니다.
     - `exact-layers`는 768 × 512에서 이 묶음과 그리기 레이어까지 94초(시험의 시간 제한 240초).
     - 크기와 메모리(2026-10-25): 스택·파노라마는 제 크기로 만들고 캔버스·텍스처 한도로 줄이지 않습니다(전에는 GPU 쪽도 옛 쪽처럼 파노라마를 캔버스 한도(`fitScale`)에 맞춰 말 없이 줄임; 옛 쪽은 P7에서 지우므로 그대로 둠).
       - CPU 다리는 샷 전체를 float로 쥡니다(픽셀당 16 B, 옛 쪽 4 B: 24 MP 샷 하나에 384 MB, 스택은 RGB로 288 MB씩). 그래서 시작하기 전에 쥘 바이트를 엔진의 메모리 예산(RAM의 70%, `memory-budget.ts`의 `memoryBudget`)과 견줍니다(`stack/budget.ts`의 `panoramaWork`·`stackWork`; 파노라마는 작은 사본으로 자리를 찾은 뒤, 원래 크기의 샷을 읽기 전에). 예산 안이면 전처럼 메모리에서 만들고(코드도 픽셀도 그대로), 넘으면 디스크로 넘깁니다(아래).
       - **예산을 넘으면 디스크로**(정함, 사용자 2026-10-24 RT-126의 "RAM 70% + 디스크"를 이 레이어에도, RT-154): 전에는 예산을 넘으면 "needs about X GB of memory"로 거절해서 8 GB Mac이 포토샵이 스크래치 디스크로 만드는 파노라마를 못 만들었습니다. 이제 예산은 메모리를 묶을 뿐 만들 수 있는 것을 묶지 않습니다.
         - 그림은 타일로 쥡니다(`core/spill-plane.ts`의 `SpillPool`·`Plane`: 한 변 512 px 안, 한도의 16분의 1 안). 한 작업의 메모리는 예산의 절반(`SPILL_SHARE`, 나머지는 캐시와 GPU의 그림 몫)이고, 넘으면 가장 오래 안 쓴 타일을 엔진의 스크래치(`render/scratch.ts`, 플랫폼 `Machine.scratch()`)에 날 바이트로 쓰고 필요할 때 다시 읽습니다(다시 계산하지 않음, 읽고 안 바꾼 타일은 다시 쓰지 않음). 커널이 읽는 부분은 사본으로 받고(`Plane.read`) 그것도 한도에 셉니다. 작업이 쥔 바이트는 캐시의 예산에도 들어가(`memory-budget.ts`의 `holdWorking`, `cache.ts`의 `trim`) 그동안 캐시가 자리를 비웁니다. 작업이 끝나면 타일과 파일을 모두 놓습니다(`render/spill-work.ts`의 `spilling`).
         - 같은 커널을 부분에(`stack/spilled.ts`): 메모리의 풀이가 그림 전체에 돌던 함수를 행(또는 열의 띠)마다 돌게 나눴습니다(`panorama.ts`의 `gridRows`·`stitchSeams`·`stitchRows`, `boundary-warp.ts`의 `stretchLines`·`edgesOf`·`markClear`·`filledBox`, `align.ts`의 `warpRows`, `merge.ts`의 `contrastRows`·`exposureWeight`·`focusWeight`, `pyramid.ts`의 `reduceRows`·`expandRows`, `box-blur.ts`의 `boxDown`(세로 상자 흐림을 행 순서로, 열마다의 누적합을 띠 사이로 넘김)). 메모리의 풀이도 이 함수를 그림 전체에 한 번 부르므로 한 곳이고, 나누기 전의 코드와 비트까지 같음을 확인했습니다. 부분은 커널이 읽는 둘레 행까지 함께 읽습니다: 스티치는 출력 부분의 가장자리 픽셀이 샷의 어디를 읽는지로 샷의 부분을 정하고(원근·원통은 안쪽이 가장자리보다 멀리 읽지 않음), 경계 휘기의 열은 그 열이 늘어나는 자리로, 정렬은 아핀의 네 모서리로, 피라미드는 2배 줄이기·늘리기가 읽는 행으로. 그래도 커널이 부분 밖을 읽으면(`ShotPart`의 `seen`, `warpRows`가 돌려주는 행) 아무것도 쓰지 않고 그만큼 더 읽어 다시 합니다. 그래서 픽셀은 메모리에서 만든 것과 비트까지 같습니다.
         - 그림 전체를 한 번에 봐야 하는 것은 이미 작은 사본에서 합니다: 자리 찾기(작은 사본의 정합), 이음매·노출(512 칸 격자: 격자를 행마다 채운 뒤 전체에서 풂), 경계 휘기가 늘이는 가장자리(1차원 배열, 띠마다 모음), 채운 상자(512 칸 격자). 그 결과를 띠마다 적용합니다.
         - 하나만 다릅니다: 가장자리 채우기(PatchMatch)는 그림 어디서든 패치를 찾으므로, 넘칠 때는 타일마다(둘레에 반 타일의 여유, 둘레에 그림이 가장 많은 타일부터, 채운 타일은 다음 타일의 그림) 채웁니다(`fillEdgesSpilled`). 채운 곳은 메모리의 채우기와 다르고, 그림이 있던 곳은 같고, 모든 픽셀이 불투명해지는 것도 같습니다. 작은 사본으로 채우고 늘리면 질감이 흐려져서 타일을 골랐습니다.
         - 거절은 디스크뿐: 넘칠 바이트(쥘 바이트 − 메모리 몫)가 스크래치의 남은 자리(`Scratch.free`, 빈 디스크에서 여유를 뺀 것: `roomOnDisk`)보다 크면 시작하기 전에 "This panorama at 30000 × 4000 px needs about 3.5 GB on disk, and 1.0 GB is free. Free up disk space, or use fewer or smaller photos."로 말하고, 스크래치가 없으면 "… and there is no scratch disk to hold the rest."(`stack/budget.ts`의 `spillFor`). 하는 중에 디스크가 차면(다른 캐시가 먼저 씀) "… ran out of room on the disk."
       - 잰 값(`panoramaBytes`·`stackBytes`의 추정; 가장자리 채우기는 그 PatchMatch가 픽셀당 쥐는 약 100 B로 고침, 전에는 48 B로 적게 셈): 6000 × 4000 샷 여섯 장의 30,000 × 4000 px 파노라마는 약 6.5 GB(샷 2.7 GB + 결과와 그 GPU 그림 3.8 GB), 경계 휘기를 더하면 약 10.4 GB, 가장자리 채우기까지 약 22.4 GB. 예산은 8 GB Mac 6.0 GB, 16 GB 12.0 GB, 32 GB 24.0 GB이고, 이제 넘으면 메모리에 예산의 절반, 나머지는 디스크: 8 GB Mac의 그냥 파노라마는 메모리 3.0 GB + 디스크 약 3.5 GB, 휘기까지 디스크 약 7.4 GB, 모두 디스크 약 19.4 GB; 16 GB는 휘기까지 메모리, 모두면 디스크 약 16.4 GB; 32 GB는 모두 메모리. 24 MP 다섯 장의 스택은 HDR·초점(피라미드) 약 5.9 GB(8 GB Mac에서 메모리), 아홉 장의 초점 쌓기는 약 7.6 GB(8 GB Mac에서 디스크 약 4.6 GB), 중앙값·평균 다섯 장 약 3.7 GB. 한 변이 16384를 넘는 파노라마는 메모리가 아니라 아래의 한 변 때문에 아직 단계로 못 넘김(G11).
       - 디스크로 갈 때의 잰 값(2026-10-25, Node의 같은 함수, 디스크 대신 메모리의 스크래치라 디스크 시간은 빠짐; 이 Mac의 부하 평균이 45–110이라 시간은 번갈아 세 번 돌린 가장 짧은 것; 모두 메모리에서 만든 것과 다른 비트 0): 샷 셋 1200 × 800의 2896 × 840 파노라마 + 경계 휘기(추정 217 MB)를 메모리 100 MB(46%, 8 GB Mac의 6.5 GB 대 3.0 GB와 같은 비율)로: 쥔 것 99.8 MB, 디스크에 99 MB 쓰고 53 MB 다시 읽음, 1.07초 대 1.15초. 같은 크기의 스택 셋을 추정의 20%로: HDR(204 MB → 41 MB) 쓰기 93 MB·읽기 159 MB, 1.22초 대 1.44초; 중앙값(122 MB → 24 MB) 쓰기 55 MB·읽기 85 MB, 0.63초 대 0.81초. 한도를 더 줄이면 같은 타일을 더 자주 다시 읽음(파노라마를 5%로: 읽기 1.5 GB, 약 3배 느림). 이 Mac의 날 디스크는 384 MB 쓰기 약 0.4초·읽기 약 0.17초(§3)라 8 GB Mac의 그냥 파노라마는 디스크 몫 3.5 GB 쓰기에 몇 초가 더해집니다. 앱의 OPFS 스크래치에서 다시 잴 것(E2E).
       - 결과가 GPU의 한 변(`maxTextureDimension2D`, 16384)을 넘으면 그 안의 타일로 만듭니다(`core/picture-tiles.ts`의 `tileBoxes`, `gpu/tiles.ts`의 `TiledPicture`, 파노라마의 `panoramaTiles`). 높이를 맞추다 한 변을 넘게 넓어진 샷도 타일로 크기를 맞춥니다(`resample-filter.ts`의 `sizedParts`: 같은 탭이라 통째로 한 것과 같은 픽셀). 단계는 아직 그림 하나를 넘기므로(타일 단계는 G11) 한 변을 넘는 파노라마는 렌더러(`gpuPanorama`)가 "over the 16384 px a side the GPU engine holds in one picture yet"으로 말하고(자르지 않으면 만들기 전에) 줄이지 않습니다. 스택의 결과는 이 사진의 크기라 늘 텍스처 하나에 듭니다.
       - GPU에서 읽기는 64 MiB 띠씩입니다(`picture.ts`의 `readRows`, `rowBands`): 16384 px 정사각형의 float는 4 GiB라 버퍼 하나(`maxBufferSize`)를 넘습니다. 모든 `floatsOf`·`levelsOf`가 같이 씁니다.
       - 찾은 자리(작은 사본의 정합)는 그대로이고, 정확한 값(`exact-layers`의 `exactPanorama`)도 같이 제 크기입니다. 시험: `test/stack/budget.test.ts`(30,000 px 계획이 제 크기, 타일마다 한 변 안, 예산을 넘으면 디스크로 가고 디스크에 자리가 없을 때만 말로, 아주 작은 예산으로 만든 파노라마·HDR이 메모리의 것과 비트까지 같음), `test/stack/spilled.test.ts`(64 KiB 풀로 스티치(원근·잘라 붙이기·자르기·원통)·경계 휘기·자르기·정렬·HDR·초점·중앙값·평균·밝게·어둡게가 메모리의 것과 0비트, 쥔 것이 한도 안, 부분 밖을 읽으면 더 읽어 다시 함, 가장자리 채우기는 그림을 지키고 모두 불투명, 디스크가 차면 `OutOfDisk`), `test/core/spill-plane.test.ts`(타일이 디스크로 갔다 비트까지 같게 돌아옴(NaN의 payload도), 읽기만 한 타일은 다시 쓰지 않음, 엔진의 스크래치로도), `test/core/picture-tiles.test.ts`(타일과 띠), `merge` 시험의 `tiled panorama n`(128 px 타일로 만든 파노라마가 통째로 만든 것과 0단계, 샷도 타일로 크기를 맞춤; 타일 한 변 128 이하)과 `spilled stack n`·`spilled panorama n`(예산 256 KiB와 메모리의 스크래치로 만든 GPU 결과가 예산 안에서 만든 것과 다른 float 비트 0, 샷도 부분으로 크기를 맞춤; `spilled fill panorama n`은 보고만).
   - 모델 묶음(2026-10-25): cutout·framing·upscale·denoise·inpaint(Content-Aware Fill과 Remove)·matting·decontaminate·face·body가 GPU 렌더러를 가짐. colorize는 셋째 묶음에서 옮김. 모델은 그대로 모델 워커에서 돌고(`onnxSession`), 모델이 보는 것은 GPU 그림을 읽은 8비트(`gpu/model-input.ts`의 `modelViewOf`, §2의 결정)이고, 예산 밖의 4 B/px라 그 한 번의 계산에만 만들고 모델이 답하면 바로 놓습니다(RT-155: 전에는 그림마다 하나를 쥐고 닫지 않아 24 MP에 96 MB, 100 MP에 400 MB가 예산 밖에 남음). 모델의 답은 비트맵이 아니라 그 그림으로 기억해서(`render/model-answers.ts`의 `answerKey`: 한 번 쓰는 비트맵에 그것이 보이는 그림을 달아 둠, 피사체·하늘·깊이·사람·물체의 캐시가 모두 그것으로 찾음) 마스크·누끼·제품 사진이 같은 답을 나눠 모델이 한 번만 돌고, 같은 그림을 다시 계산하면(누끼의 배경만 바꿈) 피사체는 GPU에서 아무것도 읽지 않습니다(`subjectMaskOf`, 마스크는 `MaskSources.subject`). 모델이 내놓은 것은 float로 올려 섞습니다.
     - 새 부품: 피사체 격자를 픽셀마다 float로(`gpu/subject.ts`의 `subjectPicture`, CPU의 정확한 값은 `core/subject.ts`의 `subjectAlphas`: 픽셀 가운데에서 쌍선형, 작은 피사체의 `detail`은 그 안의 온전한 픽셀에만(`wholePixelsIn`, 8비트의 `maskCanvas`도 이것을 씀)), 타일을 반올림하지 않고 놓기(`core/tiles.ts`의 `LevelTileSink`·`levelSink`, GPU는 `gpu/model-tiles.ts`의 `GpuTileSink`: 겹친 곳의 램프를 GPU에서), 디프린지(`gpu/decontaminate.ts`의 `defringedPicture`: 투명한 곳 둘레의 상자 + Decontaminate 100), 레이어 자신의 마스크(`gpu/mask.ts`의 `layerMaskOf`·`maskAlphaOf`: 패치도 이제 이것을 씀).
     - 나눈 것(두 엔진이 같이 씀): 누끼의 가장자리·그림자 모양(`layers/cutout/edge.ts`), 업스케일의 모델과 타일(`layers/upscale/model.ts`), 노이즈 제거의 타일(`denoiseInto`), 채우기의 구멍과 조각(`layers/inpaint/parts.ts`: 구멍 `holeOfAlpha`, 조각 `fillParts`, 512 칸 위의 구멍 `holeOnSquare`), 지우기 모델(`model-fill.ts`의 `removeModel`). `smoothSkin`은 바이트와 반올림하지 않은 단계를 모두 받습니다.
     - 0–1 밖: 누끼는 그림의 색 그대로(하양 위도), 노이즈 제거는 모델이 본(0–1로 자른) 값에서 바뀐 만큼만 그림에 더해 하양 위의 빛이 남고(`x + (clean − clip(x)) × 세기`), 업스케일은 모델이 못 본 몫(`x − clip(x)`)을 바이큐빅으로 키워 다시 더합니다. 모델의 출력 자체는 바이트처럼 0–255로 자릅니다(`planePixels`).
     - 얼굴·몸의 휘기는 유동화와 같은 `fieldMap` + `remappedPicture`(곱한 알파로 쌍선형, 가장자리 잡기)입니다. 작업 지시는 포토샵 바이큐빅이었지만 옛 쪽(`displacePixels`)과 유동화·퍼펫이 모두 쌍선형이라 같은 자리를 같은 필터로 읽게 두었습니다(바이큐빅으로 바꾸면 유동화와 같이 바꿈: 사용자에게 물음). 피부는 상자만 읽어 반올림하지 않은 단계에서 `smoothSkin`, 다시 씀(`withPart`).
     - 제품 사진(framing)은 사진을 정수 픽셀에 놓습니다(`framedPicture`). 틀은 모델의 거친 격자에서 나오므로 픽셀의 소수는 뜻이 없고 사진이 날카로운 채 남습니다.
     - 지우기 모델의 512 칸 사본과 되돌림은 포토샵의 바이큐빅(`sizedPicture`), 텍스처 채우기(PatchMatch)는 반올림하지 않은 단계에서 돕니다(패치와 같음).
     - 시험(`bench-models.ts`, 대역 모델: 피사체는 왼쪽 반, 지우기는 구멍 밖의 평균색, 업스케일은 가장 가까운 픽셀, 노이즈 제거는 5 × 5 평균; CDN 없음): `exact-layers`의 `kind n`·`kind n at half`는 GPU를 같은 단계를 모델의 답에서 CPU float로 한 값과 견줍니다(cutout 4, framing 3, upscale 3, denoise 3, inpaint 3, decontaminate 2, matting 3, face 3, body 3가지, 255/4096 안). `models` 시험은 옛 결과(`8-bit kind n`, `OLD_IS_WRONG`이 아니면 1단계 안), 바뀐 몫(`changed …`), 0–1 밖의 NaN(`bright … nonfinite`)과 하양 위의 빛(`bright … most`, 255 넘음)을 봅니다. G3 표의 기본값에는 얼굴·몸의 점, 채울 타원, 부드러운 가장자리를 줍니다(`MODEL_GIVEN`). G3 표의 `gpuLayer`는 이제 레이어의 마스크(`layerMaskOf`)와 마스크의 Decontaminate까지 옛 단계처럼 얹습니다. 숫자는 아직 재지 않았습니다(이 묶음은 하네스 없이 만듦: 메인 세션의 E2E가 찍음).
     - 아직 정하지 않은 예산(사용자에게 물음): 업스케일·노이즈 제거는 모델이 볼 그림을 바이트로 읽고(픽셀당 4 B, 옛 쪽과 같음) 결과를 float 그림으로 둡니다(16 B). 업스케일은 마지막 결과 하나를 GPU에 지녀(에이전트의 렌더·check가 다시 그릴 때 모델이 다시 돌지 않게), 268 MP(4배)에서 4.3 GB입니다.
6. **P5 그리기 레이어**
   - 글자·도형·경로·채우기·그라디언트·메시 그라디언트·패턴·브러시·라이브 페인트를 옮깁니다. 모양은 래스터, 색과 섞기는 GPU입니다.
   - 브러시 자국을 GPU에서 찍어 큰 브러시도 빠르게 합니다.
   - 첫 묶음(2026-10-25): bitmap(Pixels)·image·shape·path·text·paint가 GPU 렌더러를 가짐. 나머지(gradient-mesh·live-paint·repeat·instance·symbols·graph·dimension)는 P7의 WP7에서 옮김(아래 P7).
     - 그리기의 길(`render/drawing.ts`의 `DrawSink`): 레이어는 그리는 것을 한 번 말하고, 모양마다의 덮음(coverage)은 옛 엔진과 같은 캔버스 호출로 그린 캔버스의 알파이고(색은 불투명하게: Skia의 글자 안티앨리어싱이 색의 밝기를 따르므로), 칠(색, 그린 그라디언트 `core/vector-gradient.ts`의 `gradientPlane`·`planeAt`, 패턴)과 얹기(source-over, 그룹의 불투명도·블렌드)는 float입니다. GPU 쪽은 `gpu/drawing.ts`의 `GpuDrawing`, 같은 것을 CPU float로 한 정확한 값은 `drawing-exact.ts`의 `ExactDrawing`이고 G3의 `gpu …`가 둘을 1/4096 안으로 봅니다. 도형·경로의 표시(`VectorMark`)와 모양새 항목은 `layers/paint-ops.ts`의 `drawMarks` 하나가 말합니다. 휜 글자는 `mapped`(평평하게 그려 `mappedPicture`로 휨), 부드러운 가장자리·그림자는 덮음을 세 번의 상자 블러(`boxBlurPicture`, 시그마는 캔버스 `shadowBlur`의 절반)로 흐림.
     - 칠 위의 안쪽 획(2026-10-25): 덮음을 하나씩 얹으면 모양의 가장자리 픽셀에서 칠의 몫이 획의 몫 밖으로 비쳐(칠 위에 획이 반, 그 밑에 칠이 반의 반) 가장자리가 모양보다 진하고 칠의 색이 번졌습니다(G3의 `shape polygon, outline inside` 55단계: 16배로 그려 평균한 참값은 획만 알파 0.56, 옛 GPU 캔버스는 0.5, 새 길은 0.75에 칠 0.25). 이제 칠과 획을 한 무리로 그립니다: 칠, 그 위에 모양에 자르지 않은 두 배 너비의 획, 그리고 모양 밖을 지움(`paint-ops.ts`의 `drawMark`). 옛 결과와 1단계 안. 칠이 없으면 전처럼 모양으로 자른 획 하나입니다. 바깥쪽 획은 두 엔진 모두 칠과 획 사이의 가장자리 픽셀에 바탕이 비칩니다(알파 0.75, 참값 1); 두 덮음이 서로 나누는 몫을 더하는 얹기가 있어야 고쳐지며, 아직입니다.
     - 그림: bitmap은 옮기지 않았으면 그 픽셀 그대로(창 하나), 옮기거나 돌리면 `placedPicture`; image는 `mappedPicture`(바이큐빅, `cover`는 상자의 덮음으로 자름), 원근·워프는 `placedPicture`.
     - 브러시(`layers/paint/gpu.ts`): 보통 획은 `paintStrokes`의 캔버스 호출(부드러운 가장자리는 캔버스의 blur 필터)로 덮음을 그리고 색은 float. 자국만으로 된 붓(`dabsAlone`: 둥근 팁과 샘플 팁, 노이즈·이중 팁·질감·패턴·젖은 가장자리 없음)은 같은 `strokeDabs`(같은 간격·흩뿌리기·씨앗)를 16 px 칸으로 나눠(`brush/dab-bins.ts`) GPU에서 찍습니다(`gpu/dabs.ts`: 칸마다의 목록을 차례로, 자국의 가운데는 정수 + 소수로 둬 큰 그림에서도 f32 거리가 정확). 그 밖의 붓과 자동 마스크는 CPU의 `paintedStroke`(이미 float)로, 너무 많은 자국(표가 2^24를 넘음)도 그것으로. 얹기는 `layStroke`의 규칙 그대로 float(`STROKE` 패스, `layStrokeOnFloats`와 바이트가 반 단계 안인 것을 Vitest가 봄). 혼합 브러시는 그려 둔 것을 읽어(`DrawSink.read`) `mixDabs`를 float로(바이트와 같은 규칙, 자국마다 반올림하지 않음; 바이트와 3단계 안, 하양보다 밝은 값을 지님을 Vitest가 봄) 하고 다시 씀.
     - 자유형 그라디언트(2026-10-25): 칠(`DrawPaint`의 `freeform`)이 되어 덮음은 다른 칠처럼 캔버스의 알파이고, 색은 출력 픽셀마다 float32로 셉니다(`gpu/paint.ts`의 `freeformPicture`: WGSL 패스 하나, 홀로 선 점과 선의 조각을 저장 버퍼(`table`)에 몇 개든, 픽셀의 가운데를 상자의 픽셀로 옮겨 `freeformField`와 같은 식: 가까움으로 곱한 색을 섞고, 퍼짐이 닿는 거리, 선은 조각). 256 격자도 바이트도 없습니다. 정확한 값은 같은 식의 float64 `freeformAt`(Vitest가 원래 식과 1e-9 안으로 봄)이고 G3 `drawing`의 네 가지(몇 점·돌림, 300개의 가까운 점, 선·기울임, 반투명한 점)가 0–0.01단계, 큰 상자(6000 × 4000의 구석, 1024점·선)에서도 0.002단계입니다. 점 × 픽셀이 많으면 한 번에 2²⁸까지 줄 묶음으로 나눠 보냅니다(24 MP 4096점 2.5초도 끊기지 않음, 묶음의 비용은 4%). 옛 엔진은 그대로 둡니다(P7에서 지움).
     - 아직 8비트인 곳: 그림 붓(브러시 아트의 그림)은 캔버스가 그린 색 그대로 얹습니다(`DrawSink.picture`). 덮음은 캔버스의 8비트 알파입니다(허용: 색은 굽지 않음).
     - G5 메모: 글자와 보통 획 밖의 표시는 덮음을 상자만큼 그리지만, 글자는 그림 전체 크기로 그립니다(색마다, 모양새 항목마다 한 번). 큰 문서에서 느리면 글자의 상자로 줄입니다.
7. **P6 나가는 길**
   - 8비트 내보내기는 GPU에서 디더링합니다.
   - 16·32비트로 내보냅니다: PNG 16, TIFF 16·32 float, OpenEXR. PDF는 지금처럼 쪽마다 JPEG입니다. PSD·PSB 내보내기는 나중(§3 표)이고, 그때 쓸 픽셀 레이어 쓰기(`codecs/psd-file.ts`)는 있습니다.
   - ICC 변환·CMYK 분해를 32비트 3D 텍스처로 옮깁니다.
   - 출력 레이어(`encode`)에 비트 수(Auto·8·16·32)를 둡니다.
   - 에이전트 쪽: `export`에 `bits`를 더하고, `sample`이 하양보다 밝은 값도 말합니다.
   - 한 것(2026-10-25):
     - 출력 레이어의 `depth`(Auto·8·16·32, PNG·TIFF·"원본과 같게"에서 보임; Auto는 원본의 비트 수이고 지금 엔진은 8비트라 8: `SOURCE_BITS`). 형식이 담는 것까지만(PNG 16, PNG-8 8, TIFF 32, 나머지 8), PNG에 32를 물으면 16과 알림(`outputBitsOf`). 한국어는 `locale-ko/src/engine.ts`.
     - 쓰기: `codecs/deep-file.ts`의 `encodeDeepFile`이 float 그림(`FloatPicture`)을 16비트 PNG(`encodePng16`), 16비트 TIFF, 32비트 float TIFF(`encodeDeepTiff`: 선형 빛, 선형 sRGB 프로필, 부동소수점 예측)로. Deflate는 부르는 쪽이 주고(`Deflate`), 렌더 워커는 파일 워커(`deflateOnFiles`, TIFF는 스트립마다 여러 워커에)라 렌더 스레드가 붙잡히지 않습니다. Vitest(`test/codecs/deep-file.test.ts`)가 우리 디코더(`decodePngFloat`·`decodeTiffFloat`)로 다시 읽고(16비트는 b × 257 그대로, 32비트는 1e-6 안), Deflate를 다른 데서 해도 같은 바이트, macOS `sips`가 그 비트 수로 읽는지 봅니다.
     - **P7까지는 8비트 엔진의 바이트 / 255**를 담습니다(`render/encode.ts`의 `toBlob`이 캔버스의 바이트를 `floatsOfBytes`로). 그래서 파일은 지금도 올바른 16·32비트 파일이고 그 단계 그대로이며, P7에 파이프라인이 `Picture`를 쥐면 GPU의 `floatPictureOf`(`gpu/readout.ts`)가 같은 `encodeDeepFile`에 바로 들어가 진짜 16·32비트가 됩니다. 그때 Auto도 연 파일의 비트 수가 됩니다.
     - OpenEXR 내보내기(2026-10-25, P2의 읽기와 함께): 출력 레이어의 형식에 OpenEXR(`image/x-exr`, 무손실이라 품질·용량 없음), 16은 half·32는 float, 선형 빛, ZIP 블록을 파일 워커가 묶음(`encodeExr`의 `pack`). Auto·8을 물어도 16(`leastBitsOf`). 에이전트 `export`·`open_image`·`import_photos`도 그 형식.
     - 에이전트: `export`의 `bits`(8·16·32, 값은 출력 레이어의 `depth` 선택지에서; 목록의 글자 수 예산은 그대로, 설명을 줄여 자리를 냄). 그 사진의 파일 형식이 담으면 그 형식, 아니면 TIFF이고, 저장된 파일(JPEG 등)을 다시 읽지 않고 레이어에서 다시 그립니다(`doc`의 `bitsRender`, 에디터의 `exportedFile(…, bits)`·`renderDocumentFiles`). 대지·분할은 그 비트 수의 파일들의 ZIP, 비디오·애니메이션·PDF는 거절. `inventory.test.ts`의 CAPABILITIES에 한 줄.
     - 라이트룸 Export와 desktop `save_file`(2026-10-25): `ExportSettings`의 `bits`(Auto·8·16·32, 기본 Auto; `normalizeExportSettings`가 읽고 프리셋이 지님, Export for Screens의 배율마다 같음)가 `exportSteps`에서 출력 레이어의 `depth`가 되므로, 형식이 담지 못하면 그 형식의 최대로 쓰고 파일마다 "… holds at most … so the output is …-bit." 알림(사람에게는 toast, 에이전트에게는 그 파일의 `note`). MCP `export_photos`의 `bits`(목록에 없는 도구), `save_file`의 `bits`(`export`와 같음). 깊이는 `director-tools`의 `render/bits.ts` 한 곳(출력 레이어의 선택지에서).
     - 색 공간을 고르면 TIFF를 8비트로 다시 쓰던 곳(`export-photos.ts`의 `withProfile`: 창에서 Deflate를 풀기도 함)을 지움: 출력 레이어의 숨은 `profile`(RGB 공간, sRGB는 없음)이 파일을 쓸 때 그 공간의 프로파일을 넣음(JPEG·PNG·PNG-8·8·16비트 TIFF·16비트 PNG; 32비트 TIFF는 그 공간의 곡선을 푼 선형 빛과 그 공간의 선형 프로파일 `linearIccOf`; OpenEXR은 그 선형 빛과 그 공간의 원색 `chromaticities`(`color/profiles.ts`의 `RGB_SPACE_XY`), sRGB면 쓰지 않음: 없으면 Rec. 709). 그래서 용량 한도도 프로파일을 셈. 해상도는 `withDensity`가 TIFF도(스트립은 그대로, 해상도 태그만 제자리에서) 써서, 색 공간이 없을 때도 TIFF가 ppi를 말함(사진의 Download도). Vitest: `deep-file.test.ts`(Adobe RGB의 16비트 PNG·TIFF는 그 프로파일, 32비트는 선형 프로파일과 그 곡선을 푼 값, 세 파일이 작업 공간에서 같은 색), `density.test.ts`(8·16·32비트 TIFF), `doc`의 `export-settings.test.ts`, `director-tools`의 `export-photos.test.ts`.
   - 남은 것: 8비트 내보내기의 GPU 디더링(`ditheredBitmapOf`는 있음, 파이프라인에 잇는 것은 P7), ICC 변환·CMYK 분해의 3D 텍스처, `sample`·`check`의 float(`measuredFloatsOf`는 있음, P7), 같은 길의 깊은 PSD 내보내기(나중: §3 표). P7까지는 `convert-profile`이 8비트로 바꾸므로 다른 색 공간의 16·32비트 파일도 그 8비트 단계를 담음(파일과 프로파일은 맞음).
8. **P7 바꾸기**
   - 브랜치(워크트리)에서 파이프라인을 그 자리에서 바꿉니다: 단계 체인·판·캐시·미리보기·프레임·내보내기·굽기·추적이 `Picture`를 다루고 부품(P1)과 GPU 렌더러(P4·P5)를 부릅니다. 옛 렌더러·섞기·캔버스 코드는 지웁니다.
   - 연 파일의 깊이(P2가 남긴 것): 사진의 원본(참조한 파일)을 `decodeOpened`·`decodePngFloat`로 다시 float로 읽어 올리고, Auto는 `Photo.sourceBits`, 프로젝트는 TIFF·OpenEXR 원본의 바이트(§5 P2의 "남은 것").
   - 굽기와 에셋(RT-129): 에셋 파일은 이미 32비트 float TIFF이므로(§3 표) 형식은 그대로이고, 굽기는 `floatsOf`의 float을 바로 `writeFloatTiff`에, 에셋은 `readFloatTiff`의 float을 바로 `pictureOfFloats`로 올립니다(지금 `render/bake.ts`·`render/assets.ts`가 거치는 8비트 바이트를 뺌; `Picture`를 받는 함수는 아래 WP5a로 있음).
   - 문턱 G1–G6·G8–G10을 그 브랜치에서 통과한 뒤에만 main에 합칩니다(사용자, 2026-10-25: 타일이 들어갈 자리(Surface, 상자로 읽는 출력, 레이어마다 읽는 거리)는 이 안에서 만들고 G11 타일은 바로 다음). 섞인 상태(일부는 8비트)로 내놓지 않습니다. GPU를 쓸 수 없는 기기는 소프트웨어 WebGPU(SwiftShader)로 같은 엔진을 돌리고 느리다고 한 번 알립니다(거절하지 않음).
   - AGENTS.md(렌더 워커·레이어 설명)와 docs를 고칩니다.
   - E2E의 `engine` 프로젝트도 WebGPU를 켭니다(지금은 GPU 시험만 `engine-gpu`에서 켬). 켜면 모델이 WebGPU용 모델을 고르고(누끼는 카탈로그의 첫 모델: 대역의 결과가 1 px 다름) Metal이 2D 캔버스를 그려, WebGPU 없이 쓴 시험(제품 사진, 3D 글자 색)이 달라집니다. 그 시험은 WebGPU 쪽의 결과로 다시 보고, WebGPU가 없는 길(웹의 wasm 모델)은 따로 남깁니다.
   - G1–G6·G8–G10 전체와 `pnpm verify`, 웹·desktop E2E 전체를 돌립니다.
   - **문턱 하네스(WP0, 2026-10-25, 옛 엔진이 도는 main에 먼저 합침)**: 옛 엔진을 지운 뒤에도 문턱이 기준을 갖고, 배선(WP2)이 맞출 과녁이 있게 합니다.
     - G3 골든: 옛 엔진의 결과를 지우기 전에 얼립니다. 무엇을: `OLD_IS_WRONG` 밖의 모든 레이어 종류(`layerTools`가 아니라 `layerSpecs` 전부, GPU 렌더러가 아직 없는 것도)의 `benchProps` 한 경우를 원래 크기(1536 × 1024)와 미리보기(반 크기, 배율 0.5)로(`layers.json`), `DRAWN_OTHERWISE` 밖의 그리기 경우(`drawing.json`, 512 × 384), 그리고 판·판 안의 조정·판 안의 판·마스크(부드러운 타원, 선형)·클리핑(모양, 밝기)·녹아웃(얕게, 깊게)·Blend If·레이어 스타일을 에이전트처럼 만들어 16비트로 저장한 장면 일곱(`scenes.json`: 실제 파이프라인 전체, 코드로 만든 사진 위). `OLD_IS_WRONG`·`DRAWN_OTHERWISE`의 기준은 지금처럼 정확한 float 값(`exact-layers`, `drawing`의 `gpu …`)이라 골든이 없습니다.
     - 골든의 모양(`render/golden.ts`, 순수, Vitest `test/render/golden.test.ts`): 1536 × 1024 결과 하나가 6 MB라 전부 두지 않고 지문을 글로 둡니다. 16 × 16 칸마다 보이는 값(색 × 알파, 알파)의 평균(1/256단계), 고르게 퍼진 512 점(R2 수열, 크기에서 다시 셈)의 바이트, 칸마다 이웃과 가장 다른 두 픽셀(가장자리: 두 엔진이 먼저 갈라지는 곳)의 자리와 바이트. 경우 하나에 base64로 약 11 KB, 세 파일 합쳐 약 2 MB입니다. 견주기(`goldenApart`)는 남긴 픽셀에서 `layerApart`의 규칙(옛 캔버스가 쥔 알파 바이트로 곱한 색, 알파)으로 1단계, 칸의 평균으로 1단계. 시험 그림 파일은 커밋하지 않는다는 규칙(AGENTS.md)대로 그림이 아니라 지문만 둡니다. 경우마다 설정(`benchProps`·`DRAWING_CASES`)과 벤치 그림(이 사진과 다른 사진)의 해시를 같이 남겨, 바뀌면 "그 골든은 더 맞지 않음"(`stale`)으로 실패합니다. 기록할 때의 GPU와 옛 결과의 차이(`recorded`)도 남겨, 얼린 골든이 살아 있는 G3를 통과한 것임을 봅니다.
     - 어디에: `apps/web/test-e2e/engine/goldens/g3/{layers,drawing,scenes}.json`(Biome에서 뺌). **기록은 한 번, 옛 엔진이 도는 동안 이 Mac의 `engine-gpu` 프로젝트에서**: `pnpm test:e2e:g3-record`(`G3_RECORD=1`) 뒤 커밋합니다. 벤치 그림은 2D 캔버스가 그리므로(Metal) 다른 프로젝트·기계에서는 그림 해시가 달라 `stale`로 말합니다(그래서 SwiftShader 프로젝트는 골든을 돌리지 않음).
     - 검사: `engine/gpu-golden.spec.ts`의 checking 셋(GPU 레이어 대 `layers`·`drawing` 골든, 파이프라인 대 `scenes` 골든)과 골든도 정확한 기준도 없는 레이어가 없는지. 장면은 지금 옛 엔진 대 자기 자신이고, P7 뒤에는 GPU 파이프라인 대 옛 엔진입니다. 살아 있는 비교(`gpu-parity.spec.ts`)는 P7까지 그대로 둡니다. 옛 엔진을 지울 때 `gpu-parity`의 `8-bit …` 항목과 `parityLayer`는 골든이 대신합니다.
     - 파이프라인 대 GPU 레이어(`engine/gpu-pipeline.spec.ts`, P7 배선까지 `test.fail`): 실제 단계(`computeStep`, `bench.ts`의 `canvasStep`)와 `gpuLayer`(렌더러 + 마스크·불투명도·블렌드)를 GPU 렌더러가 있는 모든 레이어에서 768 × 512와 반 크기로, 보이는 값으로 1/4096 안. 파이프라인이 무엇을 주든(지금 `ImageBitmap`, 배선 뒤 `Picture`) float로 읽는 곳은 `bench-gates.ts`의 `floatsOfMade` 하나입니다.
     - 시험 고리는 렌더 워커의 메시지 하나(`gate`, `bench-gates.ts`의 `runGate`: `golden-record`·`golden-check`·`pipeline-parity`·`lose-device`·`device-loss`·`adapter`)와 `window.__photoE2E.gate`입니다. 스펙이 같이 쓰는 것(`OLD_IS_WRONG`, `DRAWN_OTHERWISE`, 모델 대역, `gpuTimeout`)은 `engine/gpu-gates.ts`.
     - 돌리는 법: `pnpm test:e2e:engine`(engine-gpu에 `gpu-golden`·`gpu-pipeline`·`gpu-device`가 들어감, engine에 `wide-gamut`·`large-document`), `pnpm test:e2e:swiftshader`, 기록은 `pnpm test:e2e:g3-record`.
   - **나가는 길을 `Picture`로(WP4a·WP5a, 2026-10-25, 잠든 코드로 main에 먼저)**: `ImageBitmap`을 받는 함수 옆에 `Picture`를 받는 함수를 두고, 배선(WP2)이 바꿔 부르기만 하면 됩니다. 사용자의 결정대로 **모든 출력은 상자로 읽습니다**: 그림 전체를 한 버퍼로 읽는 곳이 없고(GPU에서 읽는 것은 모두 줄 묶음, `READ_BAND_BYTES`), 조각·쪽·잘린 그림은 그 상자만 복사하거나 읽으므로 타일(G11)이 와도 다시 쓰지 않습니다.
     - 내보내기(`render/encode.ts`의 `encodePicture(device, picture, settings, sourceType)`): `encodeBitmap`과 같은 파일·알림("담는 비트 수"·"이 브라우저는 저장 못 함")·용량 맞춤(품질 찾기, 줄이기는 `scaledPicture`의 정확한 면적 평균). 두 길이 한 루프(`encodeFrames`)를 같이 쓰고, 한 크기의 그림(`Frame`: 8비트 단계·float·캔버스)만 다릅니다. 8비트는 GPU 디더(`ditheredLevelsOf`, 이제 줄 묶음마다: 저장 버퍼 하나가 그림 전체를 쥐지 않음, 문턱은 그림 안의 자리라 묶음이 몇이든 같은 바이트)로 canvas의 인코더·GIF·PNG-8·8비트 TIFF에, 16·32비트는 `floatPictureOf` → `encodeDeepFile`(P6의 `profile` 그대로), JPEG의 매트는 디더 전에 float로 섞음(`gpu/copies.ts`의 `mattedPicture`, 썸네일도 같이 씀).
     - 조각·PDF·벡터 파일(`render/export/`): 조각은 그 상자를 정확히 복사(`tiles.ts`의 `cutPiecePicture`, `framedPicture`)한 뒤 `encodePicture`(`encodePiecesOfPicture`), PDF는 쪽마다 상자를 흰 바탕 위로 복사해 디더한 JPEG(`pdf.ts`의 `encodeDocumentOfPicture`, 다른 사진은 부르는 쪽이 `ShownPicture`로 줌), 출력 전체는 `output.ts`의 `encodeOutputOfPicture`. 벡터 파일의 작성기(`VectorWriter`)는 이제 그림 대신 8비트로 읽은 것(`BasePicture`, `CutPicture`)을 받으므로 SVG·벡터 PDF가 두 엔진에 같고, GPU 쪽은 `basePictureOfPicture`, 잘린 그림은 GPU가 찾은 상자(`drawnBoxOf`)만 읽는 `cutPictureOfPicture`(`drawn.ts`).
     - 굽기·영역·추적·에셋: 굽기는 GPU가 찾은 상자(`grownBox`로 1%까지 키움)를 줄 묶음마다 `floatsOf(box)`로 읽어 바로 float TIFF에(`bake.ts`의 `cutOutPicture`, 선택 영역이면 `keepInsidePicture` 뒤; /255 왕복이 없어 0–1 밖 값이 비트까지 남음), `writePixelFile`은 늦게 오는 묶음(Promise)을 받아 하나씩 읽으며 파일 워커가 앞의 것을 묶음. 영역은 마스크의 알파를 그대로 한 채널로(`areaFileOfMask`, 묶음마다 그린 곳만 읽는 `gpu/mask.ts`의 `maskAlphaIn`), 경계는 GPU에서(`drawnBoxOf`에 문턱 `above`를 더함: 8비트의 `maskBounds`처럼 바이트 8 위). 추적은 반올림한 바이트(`trace.ts`의 `traceBytesOfPicture`, `levelsOf`: 디더의 잡음이 색 경로가 되지 않게). 에셋은 float TIFF의 묶음을 파일 워커가 읽는 대로 텍스처에 올림(`assets.ts`의 `pictureOfAssetFile`·`assetPicture`, `files.ts`의 `readPixelFileBands`; 한 채널은 검정 위 알파).
     - 시험: Vitest(`test/render/files.test.ts`: 늦게 오는 묶음이 같은 파일·하나씩·실패, 묶음으로 읽기; `drawn.test.ts`의 `grownBox`), E2E `engine/gpu-files.spec.ts`(`render/bench-files.ts`의 `parityPart('encode' | 'bake')`): 같은 8비트 입력에서 우리 작성기의 파일은 바이트까지 같고, 브라우저의 파일은 사진에서 같은 단계, 매트는 캔버스의 반올림 안, 조각·PDF·벡터의 그림이 같고, 띠 둘 이상의 디더가 바이트까지 같음; float에서 32비트 TIFF·16비트 PNG가 제 값, 굽기·마스크·에셋 왕복이 비트까지 같고 추적은 반올림.
   - **GPU 컨텍스트(WP2a, 2026-10-25, 옛 엔진이 도는 main에 먼저 합침)**: `GpuContext`(`render/gpu/renderer.ts`)가 8비트 `RenderContext`가 주는 것을 모두 줍니다. 배선(WP2)은 이것을 채우기만 합니다.
     - 출력 설정의 길(`GpuSettings`: `output`·`split`·`pdf`·`artboards`): 렌더러가 컨텍스트에 쓰고(`context.output = …`) 마지막이 이깁니다. 옛 엔진처럼 단계에서 단계로 이어 줍니다(파이프라인이 `inherited`로 채우고 다시 읽음). 빠뜨리지 않게 필수 필드입니다.
     - 다른 레이어를 홀로 그린 그림(`layer(id)`: 입력 크기의 투명한 그림, 인스턴스와 클리핑 마스크가 읽음; 렌더러가 닫음). `layerMaskOf`도 이것으로 클리핑 마스크를 찾습니다(옛 inpaint·decontaminate·patch가 `context.layer`로 찾듯이).
     - 에셋을 그림으로(`asset(id)`: `gpu/asset-pictures.ts`의 `assetPicture`): 장치마다 한 번 올리고, 에셋의 표(`asset-tables.ts`) 옆에서 같은 메모리 예산으로 지니며 에셋이 바뀌거나 장치를 잃으면 놓습니다(Vitest `test/render/gpu-asset-pictures.test.ts`). 받는 쪽은 await 전에 바로 읽고 닫지 않습니다. P7까지는 8비트 디코드(`assetPixels`)에서 올리고, 배선 뒤에는 float TIFF의 float을 그대로(`pictureOfFloats`). 에셋을 읽는 렌더러(bitmap·pattern·decontaminate·inpaint·patch, 마스크의 픽셀)는 그 그림을 그대로 쓰고, shape·path는 캔버스가 그리는 패턴 칠의 그림만 8비트로 읽어 그린 뒤 놓습니다(`assetBitmaps`).
     - 마스크의 `seen`·`own`(`GpuMaskSources`)은 그림입니다. 모양이 그 픽셀을 볼 때만(영역, 브러시의 자동 마스크) 8비트로 읽고 마스크와 함께 놓습니다(`modelViewOf`처럼 한 번 계산에만). 피사체는 `seen`의 그림으로 기억한 답을 씁니다(아무것도 읽지 않음). Vitest `test/render/mask-sources.test.ts`.
     - `bench.ts`의 `gpuContext`·`gpuLayer`는 그대로 돌고, 입력 크기를 주면 벤치의 다른 레이어도 줍니다(아래).
   - **남은 19종(WP7, 2026-10-25, main에 먼저)**: 17종이 GPU 렌더러를 가져 이제 raw(디코더와 함께: P2·P7)와 board(판은 렌더러가 아니라 파이프라인의 일)만 없습니다(`layers/gpu-renderers.ts`의 `NOT_ON_GPU_YET`). `gpuRenderers`는 나머지 모든 종류를 요구하는 타입이라 빠진 종류와 설정이 맞지 않는 렌더러는 컴파일러가 말합니다(전에는 `Partial`과 종류마다의 형 변환).
     - animation·audio·timeline: 그림을 그대로 넘김. encode·split·pdf·artboards: 위의 출력 설정 길에 씀(두 엔진이 같은 `settings.ts`).
     - video: 지금 보이는 프레임을 Pixels처럼(`gpuBitmap`). custom: 합성곱 패스 하나(커널은 `table`), 곧은 색, 자르지 않음(`filters/displace.ts`의 `convolveInto`가 정확한 값도 냄).
     - gallery(2026-10-25, 포토샵보다 낫게: 포토샵의 필터 갤러리는 8비트 전용): 효과 47개가 모두 float로 돕니다. 반올림하지 않고 하양 위·검정 아래의 빛을 지닙니다(G1·G2). 8비트 엔진의 결과는 그대로입니다.
       - 한 함수, 두 엔진: `filters/gallery.ts`의 `galleryEffect`가 레벨(`filters/levels.ts`의 `Levels`: 바이트, 또는 같은 0–255의 float)을 받아 그 종류로 돌려줍니다. 8비트 엔진은 바이트라 단계마다 담을 때 반올림하고, GPU 엔진은 float라 같은 수식에서 반올림만 빠집니다(`fillMeshFloats`·`convolveInto`처럼). 효과가 부르는 것도 float를 받습니다: 가장자리·유화·순위 필터·확산(`filters/stylize.ts`), 결정화(`filters/pixelate.ts`), 모션 블러의 평면(`filters/planes.ts`의 `toPlanes`·`fromPlanes`, 선형 빛은 바이트만), 변위(이미 받음). 순위 필터의 float는 창을 차례로 놓아 정확하지만 느립니다(시험용: GPU는 `rankPicture`).
       - float에서 정한 것(바이트에서는 같은 값: 고치기 전후 47개 효과 × 설정 넷 × 그림 둘의 바이트가 같음을 확인): 빛에서 셈하는 무게(잉크, 광선, 광택, 가장자리의 세기, 변위 지도)는 바이트처럼 0–255 안에서 읽어 하양 위의 빛은 하양으로 셉니다(예: 필름 그레인의 1 − l²이 하양 위에서 커지지 않음, 사이 효과의 음수 거듭제곱이 NaN이 되지 않음). 하양 쪽으로 들어 올리는 것(`lifted`: 광택·강조된 가장자리·문지르기·물 종이·빛나는 가장자리·어두운 획)은 하양 위의 빛을 끌어내리지 않습니다. 빛을 곱하는 무게(`lit`의 부조·질감)는 0 아래로 가지 않습니다. 변위 지도는 0–255 안이고 반올림하지 않습니다. 붓질 무늬(`strokes`)는 그림이 아니라 질감이라 두 엔진 모두 바이트로 만듭니다.
       - GPU 렌더러(`layers/gallery/gpu.ts`): 오려내기(Paper Cutout)는 패스입니다: 중앙값(`rankPicture`) 뒤 포스터라이즈(`layers/posterize/gpu.ts`의 `posterizedPicture`, 같은 패스를 같이 씀). 나머지는 CPU의 float 다리입니다: 그림을 float로 읽어(×255) 같은 함수에 넣고 입력의 알파로 올립니다(돌출·SVG 필터처럼). 24 MP에서 중간 값이 float라 바이트의 네 배 메모리를 씁니다.
       - 시험: Vitest(`test/filters/gallery.test.ts`: 모든 효과가 float·알파·NaN 없음, 하양 위 그림에서도; 한 번 담는 효과 22개는 바이트 = float의 반올림; 잉크·종이만 그리는 효과 밖은 하양 위의 빛이 결과에 닿음(자른 그림과 다름); 하양 위를 하양으로 셈과 들어 올림이 끌어내리지 않음. `test/filters/stylize.test.ts`: 가장자리·유화·확산의 float가 바이트의 반올림 전, 순위 필터는 바이트와 같고 하양 위 값을 지님). E2E: `exact-layers`의 gallery 다섯(수채화 = 벤치 값, 오려내기, 드라이 브러시, 유리, 어두운 획; 원래 크기·반 크기)이 float 함수(`bench-exact.ts`의 `exactGallery`)와 1/4096 안, `bright-tones`의 gallery 다섯(수채화·필름 그레인·질감·바다 물결은 `exactGallery`와 1/4096, 오려내기는 NaN만: 포스터라이즈가 중앙값의 1/16단계 칸을 한 단계로 키움).
     - dimension·graph·live-paint·symbols: 표시(`drawMarks`)의 덮음을 캔버스로, 칠을 float로(path처럼). 글꼴의 윤곽을 못 얻은 글자(기기 글꼴)는 캔버스가 그 글꼴로 쓴 덮음에 색을 float로(text처럼).
     - gradient-mesh: 삼각형을 float로 채우고(`core/gradient-mesh.ts`의 `fillMeshFloats`, 바이트 쪽과 같은 함수에서 반올림만 뺌: Vitest) 같은 경로의 덮음 안만 남긴 뒤 그림처럼 놓음(`placedPicture`).
     - repeat: 그린 곳의 상자(`drawnBoxOf`)만 잘라 맵마다 바이큐빅(`mappedPicture`)으로 그리고 앞의 사본 위에 float로 얹음.
     - instance: 다른 레이어(`context.layer`)를 그림처럼 놓음. 9-slice는 칸을 아홉 번 그리지 않고 패스 하나에서 픽셀마다 그 칸의 자리를 읽음(`core/nine-slice.ts`의 `nineSliceCuts`·`slicedSource`, Vitest), 곱한 알파로 쌍선형.
     - 함께 옮긴 것: GPU 렌더러가 8비트 `render.ts`에서 가져오던 것을 제 모듈로(heal의 `reach.ts`, panorama의 `match.ts`, stack의 `align-size.ts`, 글자의 `plan-draw.ts`). 이제 어떤 `gpu.ts`도 `render.ts`를 가져오지 않습니다.
     - 벤치가 다른 레이어를 줌(`bench-pictures.ts`의 `BENCH_LAYER`·`benchLayerOf`: 8비트 단계의 `clip`, GPU 컨텍스트의 `layer`·`art`). 그래서 instance(그 레이어를 옮기고 돌려 다시 그림)·symbols(세 사본, 하나는 색조와 70 %)·video(Pixels의 프레임)가 둘 다 같이 실패하지 않고 견줍니다. 이 셋의 G3 골든은 오류로 기록되어 있어 **`layers.json`을 다시 기록해야 합니다**(설정이 바뀌어 `stale`; instance·repeat·video는 `OLD_IS_WRONG`이 되어 빠지고 symbols는 새로 들어감).
     - 정확한 값(`exact-layers`): instance 다섯 가지(옮기고 돌림, 뒤집고 기울임, 원근, 9-slice 둘)와 repeat 넷(돌리는 원, 서 있는 원, 격자, 거울; 가운데 일부만 그린 레이어 위)은 `bench-exact-copies.ts`, video 셋은 Pixels와 같은 `bitmapExact`, custom 셋(벤치 값은 모두 하양을 넘김: 날카롭게, 5 × 5 부드럽게 + 오프셋, 0–1을 양쪽으로 넘는 엠보스)은 `bench-exact.ts`. repeat·instance는 투명한 위에 사본을 얹으므로 보이는 값(`shownApart`)으로 견줍니다.
     - 숫자는 아직 재지 않았습니다(이 묶음은 하네스 없이 만듦: 메인 세션의 E2E가 찍음).
     - 남은 것: gallery의 오려내기 밖 46개 효과를 GPU 패스로(지금은 CPU의 float 다리: 빠르기는 G5, 메모리는 24 MP에서 봄), raw(P2·P7), 판(배선), 0–1 밖에서 이 묶음의 G2(gallery 밖은 `bench-bright.ts`에 넣지 않음). gallery가 `OLD_IS_WRONG`이 되어 G3 골든 `layers.json`의 gallery 둘(원래 크기·반 크기)은 다시 기록할 때 빠집니다(그 전에는 골든 검사가 1단계 넘게 다르다고 말함).
9. **P8 무거운 일은 서브 프로세스로**
   - 플랫폼 인터페이스를 둡니다(`ModelRunner`, `PictureDecoder`): 인터페이스는 `@photo/platform`에, desktop 구현은 main이 띄운 프로세스에 일을 넘깁니다.
   - 처음 구현은 desktop의 `utilityProcess`에서 지금의 JS·WASM(ONNX Runtime, LibRaw, libheif)을 그대로 돌립니다. 창과 렌더 워커는 그 일을 기다리느라 멈추지 않고, 그 프로세스가 죽어도 앱은 삽니다.
   - 웹은 지금처럼 워커의 WASM입니다.
   - 엔진은 바뀌지 않습니다: 모델은 늘 `onnxSession` 한 곳으로 부르므로 그 뒤의 실행기만 바뀝니다. 바이트는 MessagePort로 넘기고(transfer), 결과는 GPU 텍스처로 올립니다.
   - 모델·디코더마다 걸리는 시간을 G5의 벤치에 더합니다.
   - 무거운 것(사람이 기다리는 동안 1초를 넘거나, 같은 일을 네이티브가 두 배 넘게 빨리 함)은 Rust로 빌드한 네이티브 타깃으로 바꿉니다: ONNX Runtime + CoreML(Windows는 DirectML), LibRaw, libheif.
     - 같은 인터페이스 뒤라서 바꿔도 부르는 쪽은 그대로입니다.
     - Mac arm64·x64와 Windows로 빌드하고 앱과 함께 서명·공증합니다.
10. **P9 HDR**
   - XDR처럼 밝은 화면에서는 하양보다 밝은 값을 그대로 보여 줍니다(WebGPU 캔버스의 `toneMapping: 'extended'`).
   - HDR로 내보냅니다(AVIF·JPEG 게인 맵).
   - HDR 병합(`stack`)의 결과를 자르지 않고 남깁니다.
   - 32비트 톤 매핑(포토샵의 HDR Toning, 노출·감마)을 둡니다.
11. **P10 문턱**
    - G1–G6·G8–G10을 모두 통과한 뒤 사용자의 G7을 받습니다(G11은 P7 바로 다음).
    - G7에서 나온 지적은 고치고 다시 받습니다.

## 6. 위험

- **메모리**
  - 24 MP 한 장의 32비트 텍스처는 384 MB이고, 지금 8비트(96 MB)의 네 배입니다. 예산(RAM의 70%)을 넘은 픽셀은 스크래치 디스크로 가서 다시 계산 대신 읽어 오지만(§3), 메모리가 적은 Mac(8 GB)에서는 디스크를 오가는 일이 잦아집니다.
  - 그래서 모든 단계를 캐시하지 않고, 바뀔 만한 단계(고르고 있는 레이어 바로 아래)와 결과만 캐시합니다. GPU는 다시 계산이 빠르므로 이것으로 충분한지 G5·G8이 잽니다.
- **GPU마다 조금 다른 결과**: 시험은 정확히 같은 값이 아니라 허용 오차(1/4096)로 봅니다.
- **크기**: 텍스처 한 변이 16384라 그보다 큰 문서는 타일로 계산하고, 메모리에 들지 않는 문서는 타일을 디스크로 내보냅니다(§3, G11). 타일 경계에서 블러·왜곡처럼 이웃 픽셀을 읽는 레이어는 여유 테두리(apron)를 두고 계산해 이음매가 없어야 합니다(G3·G11이 큰 문서에서도 봄).
- **일의 크기**: 렌더러 116종을 셰이더로 다시 쓰는, 지금까지 가장 큰 일입니다. 레이어 spec과 시험(G3)이 그대로라서 하나씩 옮겨도 무엇이 달라졌는지 늘 보입니다.

## 7. 레이어 옮기는 법

한 레이어를 GPU 엔진으로 옮기는 일은 늘 같습니다(첫 예: `layers/exposure/gpu.ts`).

1. 레이어 폴더에 `gpu.ts`(워커 전용)를 둡니다.
   - `GpuRenderer`(`render/gpu/renderer.ts`)를 내놓습니다: 그림(`Picture`, rgba32float, 곧은 알파, extended sRGB)과 값을 받아 새 그림을 냅니다. 아무것도 바꾸지 않으면 입력을 그대로 돌려줍니다.
   - 수식은 8비트 렌더러가 쓰는 순수 함수(`adjust/*.ts` 등)와 같아야 합니다. 다만 0–1로 자르지 않고, 256칸 바이트 표 대신 그 수식을 셰이더에서 그대로 계산합니다.
   - sRGB 곡선은 `linear_of`·`encoded_of`, 음수의 거듭제곱은 `signed_pow`를 씁니다(`render/gpu/pass.ts`의 `WGSL_COLOR`).
2. 픽셀마다 따로 바뀌는 레이어(조정)는 `runPixelPass`입니다. 값은 `values`(f32 uniform), 곡선·표는 `table`(f32 배열, `curve_at`으로 읽음)으로 넘깁니다. 이웃 픽셀을 읽는 레이어(블러, 왜곡, 리샘플)는 그 종류의 패스를 `render/gpu/`에 한 번 만들어 같이 씁니다. 레이어마다 따로 만들지 않습니다.
   - 컨텍스트(`GpuContext`)가 8비트 `RenderContext`가 주는 것을 줍니다. 에셋(`asset(id)`)은 장치가 지니는 그림이라 await 전에 바로 읽고 닫지 않습니다. 다른 레이어(`layer(id)`)는 새 그림이라 렌더러가 닫습니다. 출력 설정(`output`·`split`·`pdf`·`artboards`)은 렌더러가 컨텍스트에 쓰고 입력을 그대로 돌려줍니다. 계산을 두 엔진이 같이 쓸 수 있으면(설정 읽기, 순수 기하) 렌더러 밖의 모듈에 두고, `gpu.ts`는 8비트 `render.ts`를 가져오지 않습니다.
3. `layers/gpu-renderers.ts`에 한 줄 등록합니다(`byKind`는 모든 종류를 요구하므로 빠뜨리면 컴파일러가 말함; 아직 없는 종류는 `NOT_ON_GPU_YET`).
4. 확인
   - G3 parity(`apps/web/test-e2e/engine/gpu-parity.spec.ts`)는 GPU 렌더러가 있는 레이어를 저절로 봅니다. 8비트 입력에서 옛 결과와 1단계(1/255) 안이어야 합니다. 원래 크기와 미리보기(반 크기, 배율 0.5) 둘 다입니다.
   - 견주는 것은 보이는 값입니다(`bench-pictures.ts`의 `layerApart`): 색은 옛 캔버스가 지닌 알파 바이트를 곱한 값, 알파는 따로. 옛 결과는 곱한 알파의 캔버스라 알파가 낮은 곳에서 곧은 색을 255 ÷ (2 × 알파) 단계로만 지닙니다(알파 1에서 색은 0이나 255). 곧은 색끼리 견주던 때 perspective-warp(121.6단계)와 svg-filter(116.5)가 알파 1–2/255인 픽셀에서만 실패했습니다(바이트 (255, 255, 0, 1), GPU (239, 192, 124, 1.09)). 캔버스가 지닌 값은 색 바이트 × 알파 바이트를 반올림한 것이라, 바이트로 반올림한 색을 그렇게 지닌 값은 정확한 값과 1단계 안입니다(불투명한 픽셀은 예전과 같이 반 단계).
   - 벤치(`BENCH_ENGINE=gpu`)로 24 MP 시간을 재 `docs/bench/engine-gpu-32bit.json`에 남깁니다. 옛 엔진보다 느리면 안 됩니다(G5).
   - 차이가 1단계를 넘으면 어느 쪽이 맞는지 포토샵의 수식으로 보고, 옛 쪽이 틀렸으면 그 사실과 근거를 이 문서에 적습니다. 기준을 느슨하게 하지 않습니다.

### 옛 엔진이 틀린 곳

GPU 렌더러가 옛 결과와 1단계 넘게 다른 레이어는 어느 쪽이 맞는지 보고 여기에 적습니다. G3 시험(`gpu-parity.spec.ts`의 `OLD_IS_WRONG`)은 이 목록의 레이어만 1단계 기준에서 빼고, 그래도 오류 없이 계산되는지는 봅니다.

- **adjust**(시험 값에서 39.7단계): 옛 렌더러는 빛 슬라이더(노출·대비·하이라이트 …) 뒤에 각 채널을 바이트로 자른 다음 채도·생동감을 계산합니다(`Uint8ClampedArray` 표). GPU는 하양보다 밝은 값을 그대로 넘겨 채도·생동감이 그 값을 봅니다. 사용자의 결정("단계 사이에서 자르지 않음", G2)과 라이트룸·Camera Raw(float로 처리해 슬라이더 사이에서 자르지 않음)가 GPU 쪽입니다. 예: 입력 (32,255,0) → 옛 (6,255,0), GPU (103,520,24), 화면 (103,255,24).
- **duotone**(1.97단계): 옛 렌더러는 휘도를 `| 0`으로 내립니다. float 합이 정수 바로 아래에 떨어지면 한 단계 어두워집니다(JS에서 256 회색 중 62개). 대비가 그 차이를 키웁니다. GPU는 내리지 않습니다.
- 시험 값(`benchProps`)에서는 1단계 안이지만 다른 값에서 옛 쪽이 틀린 곳:
  - adjust의 프로필: 옛 쪽은 17³ 바이트 표를 읽어 격자점에서 잘려 프로필 자신의 함수에서 25단계까지 벗어납니다. GPU는 `lookOf`를 Oklab에서 그대로 계산합니다(`profileColor`와 0.58단계 안). 표 자체도 이제 바이트로 반올림하지 않고 함수의 float을 담습니다(2026-10-23, 격자점에서 float32의 반올림 안; 8비트 쪽은 픽셀을 쓸 때 한 번만 반올림).
  - 교정(Proof Colors)·색역 경고(LUT 레이어의 색 보기 에셋, `color/view.ts`): 옛 쪽은 17³ 표를 삼선형으로 읽어 정확한 교정과 12.3–15.4단계(p99 3.9–5.9, 무작위 색 3,000개, 설정 다섯), 색역 경고는 기본 인쇄기에서 3,000색 중 773색이 회색과 원래 색 사이로 번집니다(`test/color/color-view-gpu.test.ts`가 바꾸기 전에 실패). GPU는 프로파일의 단계를 픽셀마다 돌려 정확한 값과 0.002단계, 경고는 한계 ±0.01 ΔE 밖에서 틀림 0(위 §3의 줄). 8비트 쪽은 엔진을 바꿀 때까지 그대로입니다.
  - 곡선(점 곡선): 옛 쪽은 이어진 세 표 사이에서 반올림해 1.48단계까지.
  - 색 혼합(mixer): 옛 쪽은 색상을 0.5° 칸 720개로 내려, 이웃 띠의 값이 크게 다르면 10단계까지(예: 파랑 채도 −90 옆 보라 +80, (53,0,255) → 옛 217, GPU 227).
  - 그라디언트 맵의 노이즈 그라디언트: 옛 쪽은 256색 램프에서 가장 가까운 색, GPU는 그 사이를 읽음.
- 두 엔진 모두에서 고친 것: 레벨의 휘도 히스토그램이 같은 내림 버그로 회색을 한 단계 아래 칸에 넣었습니다(정수 `lumaLevel`로). 평활화(equalize)는 이미 반올림하는 `Uint8ClampedArray` 앞에 +0.5를 더해 반 단계 밝았습니다(뺌, 옛 결과가 많아야 한 단계 바뀜).
- 블러: GPU 블러는 같은 세 상자 블러를 float로 계산한 정확한 값과 0.001단계 안입니다(창의 합을 정수로 정확히 더한 뒤; float 합일 때는 0.03단계). 옛 블러는 통과마다 바이트로 반올림하고, 큰 반경에서 작은 사본을 흐려 키우며(12 px에서 8단계, 60 px에서 10단계), 곧은 알파 그대로 흐려 투명한 가장자리에 숨은 색이 번집니다(5단계). 그래서 블러는 옛 결과가 아니라 정확한 값과 견줍니다(1/4096 안).
- 마스크를 거친 섞기: 옛 쪽은 세 번 반올림해 2.6단계까지, GPU는 정확한 값과 0.5단계 안.
- **0–1 밖의 섞기**(사용자, 2026-10-23, RT-121): 포토샵이 32비트에서 허락하는 모드(표준·곱하기·어둡게·밝게·차이·선형 닷지(추가)·빼기·나누기·어두운 색상·밝은 색상·색조·채도·색상·광도; RT-135로 다섯이 더해짐)는 값 그대로 섞고 자르지 않습니다. 나누기는 검정(과 0 아래)으로 나눌 때 1/255로 나눠 유한하고 이어지며 검정은 검정이고, 0 아래의 나누는 색이 색을 뒤집지 않습니다(`DIVIDE_FLOOR`). 어두운·밝은 색상은 색 하나를 통째로 고르므로 값은 그대로입니다. 비분리 넷의 색 자르기(clip_color)는 0 쪽만 남깁니다: 1 위에서 자르면 휘도가 1을 넘을 때 `(1 − l) / (x − l)`이 음수가 되어 색의 순서가 뒤집혔습니다(c = (2, 1.5, 1.2) → 빨강 1.0, 파랑 2.3). 0 쪽 자르기는 순서를 지키고, 휘도가 0 이하면 그 회색입니다. 나머지 모드(디졸브의 섞기, 스크린·오버레이·소프트·하드 라이트·색상 닷지·번·제외, RT-135의 선형 번·선명한·선형·핀 라이트·하드 혼합)는 섞는 식의 입력만 0–1로 두고(포토샵 16비트와 같은 결과) 그 밖의 계산은 float 그대로입니다. 규칙은 `core/blend-modes.ts`의 `FLOAT_BLENDS`·`blendColors`(정확한 값)와 `gpu/blend.ts`가 같이 갖습니다. 그래서 색조·채도·색상·광도는 결과가 1을 넘는 곳에서 옛 엔진(8비트, 위로도 자름)과 다릅니다(시험 그림에서 색상 47.6, 색조 20.3단계). G3는 이 넷을 옛 결과와 1단계로 보지 않고, 옛 결과를 그 규칙(위로도 자름)의 정확한 값과 1단계 안으로(`8-bit rule …`), GPU를 float 규칙의 정확한 값과 1/4096 안으로 봅니다. 두 규칙의 차이는 그 자르기 하나뿐입니다. 모든 모드를 1을 넘고 0 아래인 입력에서도 정확한 값과 1/4096 안으로 봅니다(`exact bright …`, Vitest `test/core/blend-modes.test.ts`).
- **0–1 밖의 Blend If**(RT-122, 사용자의 2026-10-23 결정을 따름: 1을 넘는 값은 남고, 끝에 둔 슬라이더는 한계가 없음): 두 점이 모두 255인 흰 끝은 위로 열려 있어 하양을 넘는 값도 안으로 셉니다. 두 점이 모두 0인 검은 끝은 아래로 열려 0 아래 값도 안입니다. 한 점이라도 안으로 옮긴 끝은 0–255 밖에서도 그 한계 그대로이고, 끝까지 가는 페이드(예: 흰 쌍 200–255, 검은 쌍 0–50)는 그 너머로 이어져 255(0)에서 무게 0이고 그 밖도 0입니다(레드팀 재검토: 바깥 점만 보던 때는 254.9에서 0, 255.1에서 1로 튀었음). 전에는 흰 끝이 255에 있어도 255를 넘는 값의 무게가 0이라, 아래의 검은 끝만 옮겨도 노출을 올린 하이라이트에서 레이어가 사라졌습니다. 두 엔진이 같은 규칙입니다(`core/blend-if.ts`의 `rangeWeight`, `gpu/blend-if.ts`). parity는 0–255 밖의 그림(사진 × 2.5 − 0.4, 레이어 × 2.2 − 0.1: 회색이 하양과 0을 건넘)에서도 정확한 무게와 1/4096 안으로 봅니다(`gpu … bright`, 끝까지 가는 페이드 둘 포함).
- **0–1 밖의 톤·색 레이어**(2026-10-24, RT-127·128·132·136·137; 사용자의 "0–1 밖의 값은 float로 남고 색을 뒤집지 않음"과 "포토샵이 바닥, 더 나은 쪽을 고름"을 따름): 8비트 수식이 입력을 0–1로 여기던 곳을 고쳤습니다. 0–1 안의 결과는 레벨만 빼고 그대로입니다. CPU의 float 수식(Vitest)과 셰이더가 같습니다.
  - **레벨**(`adjust/levels.ts`의 `levelCurve`, 두 엔진 같음): 입력 점 밖을 자르지 않습니다(포토샵 8·16비트는 자름). 검은 점 아래는 감마 곡선을 거울로(0을 중심으로 홀함수, 확장 sRGB 곡선과 같은 관례), 흰 점 위는 하양에서의 접선(기울기 1/감마)으로 이어 갑니다. 곡선(Curves)이 마지막 구간을 따라 이어 가는 것과 같고, 거듭제곱을 그대로 이으면 감마 0.1에서 t¹⁰으로 터지지만 접선은 그렇지 않으며, 감마 2와 0.5는 그래도 서로를 정확히 되돌립니다. 그래서 흰 점을 내렸다 출력 흰 점으로 내리면 하이라이트가 돌아옵니다. 0–1 안에서도 입력 점 밖의 값이 출력 점에 납작하게 붙지 않고 이어집니다(출력 검정·하양을 옮겼을 때만 보이고, 8비트는 바이트로 자름). 감마로 중간 톤을 밝히면 하양 위의 값은 그 접선(기울기 1보다 작음)으로 눌립니다: 곡선과 같은 성질이라, 흰 점을 내리는 것처럼 모든 값을 올리는 설정으로 보지 않습니다.
  - **교정**(`core/calibration.ts`의 `shadowShare`·`calibratedLight`): 그림자 색조의 무게가 하양에서 0이고 그 위도 0입니다. 전에는 `1 − ∛y`가 음수가 되어 GPU에서 NaN(음수의 거듭제곱), CPU에서는 가장 밝은 빛에 다시 색조가 들었습니다.
  - **선택 색상**(`adjust/selective-color.ts`의 `selectiveColorOf`, 8비트도 이것을 씀): 아홉 색의 무게는 0–1 안에서 합이 꼭 1인데 밖에서는 넘었습니다(3배 하양의 하양 무게 5). 합이 1을 넘으면 나눠 1로 둡니다. 상대 방식의 잉크는 하양까지 모자란 만큼이라 하양 위에서는 0입니다(전에는 음수가 되어 시안을 빼면 빨강이 줄었음: (3,3,3)에 하양 시안 −50 → 빨강 −2). 절대 방식은 하양 위의 빛에서 하양에서와 같은 몫을 가져갑니다(3배 하양에 시안 +50 → 빨강 1.5; 전에는 하양 위가 모두 0.5로 납작). 그래서 빛이 하양 위에 남고, 노출과 선택 색상의 순서를 바꿔도 하양 위에서 같습니다. 어느 채널도 0 아래로 밀리지 않고, 시안·마젠타·노랑을 빼면 그 채널이 내려가지 않습니다.
  - **색조/채도**(`layers/hue/color.ts`, 같은 HSL을 쓰는 색 균형의 광도 유지와 색 혼합도: `render/gpu/color.ts`의 `WGSL_HSL`): HSL을 채도 대신 크로마(가장 큰 값 − 가장 작은 값)로 지닙니다. 채도는 크로마 ÷ 그 밝기의 여유(1 − |2l − 1|)인데, 여유가 하양·검정에서 0이고 그 밖에서 음수라 색을 잃거나(most + least = 2) 보색으로 뒤집혔습니다. 밝기를 옮길 때 여유 안의 크로마는 채도를 지닌 채 옮기고(0–1 안의 HSL 그대로), 여유를 넘는 크로마(sRGB 밖 색, 하양 위의 빛)에는 밝기를 올리면 1 − k, 내리면 1 + k를 곱합니다(0–1 안에서 밝기를 올리는 것이 채널마다 하양 쪽으로 k만큼 가는 것과 같게). 채도를 잴 여유는 하양·검정 밖에서 거울로 재서 양쪽이 이어지고, 하양 위의 회색은 회색으로 남습니다. 밝기를 올리면 어떤 값도 내려가지 않고(하양 위의 빛이 남음, +100에서 모든 값이 하양 이상; 전에는 +100이 모두 1로 납작), 내리면 어떤 값도 올라가지 않습니다. 색 입히기는 하양 위에서 색 없이 그 빛입니다(전에는 보색).
  - **adjust의 생동감**: 이미 채색된 색을 아끼는 무게 1 − 퍼짐이 0 아래로 내려가지 않습니다. 퍼짐이 1을 넘으면 계수가 음수가 되어 (3, 0.5, 0.5)의 빨강이 생동감 +100에서 시안이 됐습니다.
  - **톤의 흰색·검정 계열**(`layers/tone/curves.ts`의 `endsChannel`, 두 엔진 같음): 밝은 색은 곱해서(색조 유지), 64/255보다 어두운 색은 고르게 옮겨서 휘도를 같은 만큼 옮기는데, 어두운 색이 지니는 색(채널 − 휘도)의 몫 1 + 옮김 ÷ 64/255가 검정 계열 −84 아래에서 0 아래로 내려가(−100에서 −0.2) 가장 어두운 색이 보색으로 뒤집혔습니다(검정 밖이라 안 보이다가 뒤 레이어가 검정을 올리면 보임). 그 몫은 0에서 멈춥니다: 거기서는 새 휘도의 회색이고, 몫이 0 이상인 곳은 전과 같습니다. 휘도가 0 아래인 색(sRGB 밖)도 64/255보다 어두운 색과 같은 몫을 받습니다: 전에는 몫 1이라 휘도가 0을 건널 때 색이 튀었습니다. 휘도를 0 아래로 옮기는 것은 레벨의 검은 점처럼 그대로 둡니다(뒤 레이어가 올리면 순서대로 돌아옴). 8비트 결과는 같습니다(바뀐 곳은 모두 0으로 잘리던 곳).
  - **포인트 색상**(`adjust/point-color.ts`의 `pointColorMove`, 셰이더도): 회색(Oklab 크로마 0)은 돌릴 색조가 없어 색조 0으로 둡니다(adjust와 같음). WGSL의 `atan2(0, 0)`은 정해지지 않아(Metal은 0) 다른 GPU에서 회색에 NaN이나 아무 색조가 들 수 있었습니다. 회색은 색조·채도 변화를 받지 않고 회색으로 남으며, 고른 색에 가까우면 밝기만 받습니다(크로마가 아주 작은 이웃 색과 이어짐). 같은 이유로 각도 그라디언트의 가운데 픽셀도 0(Math.atan2와 같음)이고, 셰이더의 모든 `atan2`가 (0, 0)을 고르는지 Vitest가 봅니다(`test/render/wgsl-names.test.ts`). G2의 시험 그림은 16줄마다 회색 줄을 두고, 회색을 고른 포인트 색상을 CPU와 견줍니다.
  - **평활화**(`adjust/tones.ts`의 `equalizedOf`, 셰이더도): 하양 위와 검정 아래는 표의 끝에서 곧게(기울기 1, 끝에서의 거리 그대로) 이어 갑니다. 전에는 표의 마지막 칸을 따라 이어 갔는데, 그 칸은 한 단계의 개수라 뜻이 없습니다: 하양에 닿는 단계가 없으면 납작해서 하양 위의 빛이 모두 하양이 되고, 하양 위의 빛이 많으면(하양으로 셈) 가팔라서 2배 하양이 수십 배로 튀었습니다. 표의 끝은 어떤 양에서도 검정 0, 하양 1이므로 끝 밖의 값은 그대로이고, 순서를 지키며 올라갑니다. 곡선처럼 끝 구간을 잇지 않는 것은 곡선의 끝은 사람이 그린 기울기이고 평활화의 끝은 개수의 우연이기 때문입니다.
  - **명료도**(presence의 `midtoneShare`, 스캔에서 찾음): 중간 톤 무게 1 − (2l − 1)²가 하양·검정 밖에서 음수(2배 하양에서 −8)라 명료도가 여러 배로 거꾸로 걸렸습니다. 0 아래는 0입니다.
  - 그대로인 것(확인함): 노출·채널 혼합·사진 필터·교정의 행렬·프로필 변환·필터 룩은 선형이거나 홀함수 곡선, 곡선은 끝 구간을 따라 이어 감, 그라디언트 맵·듀오톤은 끝의 색(그라디언트 끝 너머의 색은 없음), LUT는 표의 정의역에서 멈춤(ICC CMM처럼), HDR 토닝은 픽셀마다 양수 이득, 그 밖의 `clamp`는 모두 무게·마스크·위치에 걸림.
- 레이어 스타일: 옛 쪽은 효과가 보이는 곳(마스크)을 단계마다 바이트로 반올림합니다. 대부분은 1.5단계 안이지만(그림자 0.8, 광선 0.8, 새틴 1.5; 512 × 384의 둥근 상자, 같은 계산을 float로 한 값과 견줌) 두 곳은 눈에 보이게 틀립니다. 그래서 스타일은 옛 결과가 아니라 정확한 값과 견줍니다(`render/style-exact.ts`, 1/4096 안).
  - 매끄러운 경사·엠보스: 높이를 바이트로 흐린 알파에서 읽어 1/255(안쪽 경사는 2/255) 계단이 되고, 빛은 이웃 사이의 기울기라 그 계단이 띠로 빛납니다. 안쪽 경사 3%의 하이라이트가 20.6단계(바이트 47, float 26.4), 그림자가 22.5단계, 엠보스 4%는 15.7·16.4단계 다릅니다. 거리로 높이를 재는 끌(chisel)은 0.5단계 안입니다.
  - 반원(half-round) 윤곽: 바이트는 256칸 표를 거치는데 이 곡선은 0에서 가팔라 1단계가 22.6단계(0.088)가 됩니다. 그래서 흐린 그림자의 끝에서 1 아래로 떨어지는 곳이 0으로 끊겨 계단이 남습니다(4% 그림자의 끝에서 16.9단계: 바이트 0, float 16.9). float는 끝까지 이어집니다.
- 이웃 픽셀을 읽는 레이어(P4 둘째 묶음, 2026-10-23). GPU 쪽은 모두 같은 수식을 float로 정확히 푼 값(CPU의 순수 함수에 float를 넣은 것)과 견줬습니다(Deno + wgpu/Metal, 384 × 512, 불투명한 그림과 알파가 0–1로 바뀌는 그림). 옛 결과와는 아래 이유로 다르므로 G3에서 `OLD_IS_WRONG`에 넣었고, 실제 단계 수는 G3 실행이 찍습니다.
  - **blur**(정확한 값과 0.02단계 안: 가우시안·박스·모션·회전·줌·표면·스마트·평균·틸트 시프트·아이리스·필드): 옛 쪽은 큰 반경에서 작은 사본을 흐려 키우고 통과마다 바이트로 반올림하며 곧은 알파로 흐립니다(위 블러 줄: 12 px에서 8단계, 60 px에서 10단계, 투명한 가장자리 5단계). 시험 값은 짧은 변의 3.6 %라 작은 사본 길입니다. 틸트 시프트·아이리스·필드는 그 블러 넷을 섞으므로 같은 차이가 섞입니다.
  - **sharpen**(정확한 값과 0.001단계 안, 한 픽셀만 문턱 위에 걸려 12단계): 옛 쪽은 4 px이 넘는 반경(시험 값 5.75 px)에서 작은 사본의 블러와 견주어 날카롭게 합니다. Amount 135 %가 그 차이를 키웁니다.
  - **sketch**(0.002단계 안): 옛 쪽은 회색을 바이트로 반올림하고, 반전한 회색을 작은 사본으로 흐립니다(시험 값 짧은 변의 1.2 %). 닷지는 회색 ÷ (1 − 블러)라서 블러가 하양에 가까운 곳에서 블러의 오차가 (1 − 블러)²로 나뉘어 커집니다.
  - **tone**(0.001단계 안): 옛 쪽은 영역의 밝기를 긴 변 256 px 사본에서 재고(캔버스의 축소는 칸의 평균이 아니라 몇 픽셀을 읽음), 이득을 256칸 표에서 반올림한 칸으로 읽습니다. GPU는 원본 크기에서 같은 반경(긴 변의 %)으로 흐리고 곡선을 16배 촘촘히 읽습니다. 256 px보다 작은 그림에서는 옛 반경이 긴 변의 %가 아니라 2.56 px × 값이었습니다.
  - **presence**(정확한 값과 0.001단계 안): 옛 쪽은 안개를 걷은 결과를 바이트로 반올림하고 0–1로 자른 뒤에 텍스처·명료도의 밝기를 잽니다. 시험 값(텍스처·명료도·안개 걷기 25)에서 옛 결과와 4.08단계(투명한 그림 2.94단계), 셋 중 하나만 켜면 0.5단계 안입니다.
  - **high-pass**(0.001단계 안): 불투명한 그림은 옛 결과와 0.5단계 안이지만, 옛 쪽은 곧은 알파로 흐려 투명한 곳의 숨은 색이 번집니다: 알파가 바뀌는 그림에서 7.7단계(반경 ½배 미리보기 11.3단계). 시험 그림은 불투명이라 G3에는 넣지 않았습니다.
  - **pixelate**(모자이크는 정확한 값과 0단계, 결정화·점묘·메조틴트·조각은 옛 결과와 0.5단계 안): 옛 모자이크는 칸의 색을 캔버스로 줄인 사본에서 가져오므로 칸의 평균이 아니고, 시험 값의 4단계 포스터라이즈가 그 차이를 한 단계(85) 넘게 키울 수 있습니다. 면 분할(Kuwahara)은 평균 0.52단계이지만, 두 상자의 분산이 같을 때 float 순서에 따라 다른 상자를 골라 색이 바뀌는 픽셀이 있습니다(색 입방체의 같은 밝기의 다른 색에서 66단계). 수식이 그 자리에서 정해지지 않는 것이라 기준을 바꾸지 않았습니다.
  - **halftone**(같은 그리기 수식과 0.02단계 안): 옛 쪽은 점의 크기를 캔버스로 줄인 사본(칸의 평균이 아님)에서 정하고, 격자를 `v += step`으로 쌓아 갑니다. GPU는 칸의 평균과 `−reach/2 + k·step`의 격자입니다.
  - **noise-reduction**(정확한 값과 0.01단계 안, JPEG 격자는 한 픽셀이 문턱에 걸려 0.75단계): 옛 쪽은 이미 가장 가까운 단계로 반올림하는 `Uint8ClampedArray`에 넣기 전에 0.5를 더해 반 단계 밝았습니다(round-half-even에서 .5에 걸리는 값이 한 단계 위로: 평평한 회색 1의 빨강이 2로). 평활화와 같은 버그라 두 엔진 모두에서 고쳤습니다(`test/filters/detail.test.ts`).
  - **mirror**(옛 결과와 0단계): 옛 쪽은 뒤집은 반쪽을 원래 반쪽 **위에** 그려서(source-over), 투명한 그림에서는 원래 반쪽이 비쳐 대칭이 되지 않았습니다. GPU는 바꿔 넣습니다. 시험 그림은 불투명이라 G3에서는 같습니다.
  - **grain**(정확한 값과 0단계: 같은 시드의 노이즈를 float로, 알갱이 사이는 쌍선형, Overlay): 옛 쪽은 작은 노이즈 캔버스를 사진 크기로 늘릴 때 캔버스의 필터를 따르는데, 브라우저 안(Chromium, Metal)에서 정확한 값과 9.4단계(크기 1.5, 거칠기 60·색 9.3) 다르고 늘리지 않는 크기 1에서는 0.8단계입니다. CPU 캔버스는 8 px을 12 px로 늘릴 때 쌍선형 212.5 대신 223을 줍니다(GPU 캔버스는 212). 거칠기가 만드는 노이즈 값은 옛 쪽처럼 0–1 안으로 둡니다. Deno 하네스에서 잰 "옛 결과와 0.001"은 브라우저의 캔버스가 아니었습니다(2026-10-23, 레드팀 RT-34).
  - 옛 결과와 1단계 안: offset(0), glitch(0, 같은 시드의 띠), vignette(0.58).
- 기하·휘기 레이어(2026-10-23). GPU 쪽은 같은 계산을 CPU에서 float로 한 값(`render/bench-exact-geometry.ts`, 레이어마다 두 가지 넘는 값)과 견줍니다. 아래 숫자는 모두 Deno + wgpu/Metal 하네스(384 × 512)이고 브라우저의 캔버스가 아닙니다. 옛 쪽이 캔버스로 그리는 곳(변형·콜라주·리사이즈의 high, 테두리·캔버스 크기)은 하네스에서 잴 수 없어 G3 실행이 찍습니다.
  - 정확한 값과: crop·wide-angle·perspective-warp·border 0단계, resize·content-aware-scale 0.0001, lens-correction 0.0002, distort·liquify·puppet 0.004, collage 0.012, transform 0.018, perspective-crop 0.02, displace 0.036.
  - 옛 결과와 0.5단계 안(같은 지도를 바이트로 한 번 반올림): shear·distort·wide-angle·perspective-warp·liquify·puppet·perspective-crop, 가운데로 두지 않은 displace, 디테일 보존 밖의 리사이즈 필터, 늘리지 않는 content-aware-scale.
  - **resize**: 옛 쪽은 브라우저가 정하는 캔버스의 축소(`imageSmoothingQuality`)로 줄이고, 디테일 보존은 바이트로 반올림·자른 결과를 날카롭게 해 5.04단계 다릅니다. GPU는 같은 필터(`core/resample-filter.ts`)를 float로, high·medium·low는 바이큐빅·쌍선형으로 정했습니다(`SMOOTHING_FILTERS`).
  - **transform**: 옛 쪽은 기울인 그림을 캔버스의 `drawImage`(high)로 그립니다. GPU는 원근·워프와 같은 그물(바이큐빅)이고 그 그리기의 float 값과 0.018단계 안입니다.
  - **collage**: 옛 쪽은 칸마다 사진을 캔버스(high)로 줄여 그립니다. GPU는 같은 그물(바이큐빅)입니다.
  - **content-aware-scale**: 이음매 깎기는 두 엔진이 같고(0단계, `filters/seam-carve.ts`가 float도 받음), 깎고 남은 만큼 늘리는 데서 옛 쪽은 캔버스(high), GPU는 바이큐빅 필터입니다.
  - **lens-correction**(시험 값에서 4.62단계, 다른 값에서 10.6): 옛 쪽은 색수차의 띠(fringe)를 바이트에서 재고 8단계에서 딱 끊어, 그 언저리의 픽셀이 다른 쪽으로 넘어갑니다. 띠 제거를 끄면 0.575단계입니다. GPU는 같은 판정을 float에서 합니다.
  - 시험 값에서는 보이지 않지만 옛 쪽이 틀린 곳: displace의 "가운데로"(Centered)는 옛 쪽이 지도를 바이트로 반올림하고 0–255로 잘라 135–178단계 다릅니다(GPU는 자르지 않고 −1–1로 옮김). displace와 perspective-crop은 옛 쪽이 곧은 알파로 섞어 투명한 가장자리의 숨은 색이 번집니다(GPU는 곱한 알파). displace의 지도에서 투명한 픽셀은 두 엔진 모두 검정(가운데)으로 읽습니다.
- 셋째 묶음(2026-10-23). 숫자는 Deno + wgpu/Metal 하네스이고, 브라우저의 캔버스를 거치는 옛 결과(그라디언트·패턴)는 G3 실행이 찍습니다.
  - **filter**(옛 결과와 시험 값 1.61단계, vintage 6.69, vivid 14, noir 32, sepia 30; GPU는 정확한 값과 0.0001): 옛 쪽은 룩의 행렬을 바이트로 내리고(`| 0`) 0–255로 자른 다음 톤과 섞기를 합니다. GPU는 같은 행렬·곡선(`layers/filter/looks.ts`, 두 엔진이 씀)을 자르지 않고 계산합니다.
  - **point-color**(옛 결과와 시험 값 21단계, 다른 값 11.7·49; GPU는 정확한 값과 0.011): 옛 쪽은 이동을 33³ 바이트 표로 만들어 읽으므로 격자점 사이와 잘린 값에서 벗어납니다. GPU는 `pointColorMove`를 Oklab에서 그대로 계산합니다.
  - **convert-profile**(시험 값 sRGB는 그대로라 G3 1단계 안; 다른 공간에서 옛 결과와 Adobe RGB 3.09, ProPhoto 1.18, Display P3 절대 1.11단계, GPU는 정확한 값과 0.0001): 옛 쪽은 변환을 33³ 표로 읽습니다. GPU는 행렬과 감마(`layers/convert-profile/linear.ts`의 `rgbConversion`, `colorTransform`과 2e-4 안인 것을 Vitest가 봄)로 합니다. G3에는 넣지 않았습니다.
  - **colorize**(옛 결과와 시험 값 97단계, 다른 값 119·151; GPU는 정확한 값과 0.005, 자른 GPU 결과와 옛 결과는 0.58): 옛 쪽은 슬라이더·초점으로 옮긴 색이 sRGB 밖이면 바이트로 자릅니다. 그 밖의 계산은 같은 코드(`colorizeGrids`·`colorizeLinear`)라 자르면 같습니다. 모델은 벤치에 없어(두 엔진이 같은 코드로 부름) 벤치는 손으로 칠하기(Auto 끔, 초점 하나)로 견주고, 하네스에서 만든 모델 답으로 GPU와 옛 쪽이 0.58단계 안인 것을 봤습니다.
  - **gradient**(GPU는 정확한 값과 0.0006단계, 7가지): 옛 쪽은 캔버스 그라디언트와 노이즈 램프를 따릅니다. 하네스에서 캔버스를 흉내 낸 값으로 각도 0.9, 다이아몬드 + 오버레이 1.9, 반사 + 색조 5, 노이즈 10–14단계 다르고, 선형·원형은 브라우저에서만 잴 수 있습니다. 브라우저 숫자를 보고 G3의 `OLD_IS_WRONG`에 넣을지 정합니다(지금은 넣지 않음).
  - **pattern**(GPU는 정확한 값과 0.015단계): 옛 쪽은 캔버스 패턴의 변환과 필터를 따릅니다(브라우저에서만 잼). gradient와 같이 G3 숫자를 보고 정합니다.
  - **stylize**의 유화: 공유 Kuwahara라 분산이 거의 같은 두 상자에서 옛 쪽(float32 합)과 GPU가 다른 상자를 고를 수 있습니다(시험 그림의 0.2% 채널, 최대 48단계). 시험 값의 방법은 엠보스라 G3에는 걸리지 않습니다. 다른 방법은 모두 옛 결과와 0.5단계 안입니다.
  - **svg-filter**: 옛 결과와 0.5단계 안(반올림만). 필터 그래프를 float로 푸는 CPU 다리(`onPlanes`, `svgFilterFloats`)라 24 MP 3000 × 2000에서 29.5초로 옛 쪽(28–34초)과 같습니다. GPU 패스로 옮기는 것은 G5에서 봅니다. 돌출(stylize의 extrude)도 CPU 다리입니다. 전달 함수(`feComponentTransfer`의 감마·표·선형·이산)와 linearRGB 변환은 표를 거치지 않고 픽셀마다 계산합니다(사용자, 2026-10-23: 이산은 픽셀마다 정해 계단이 또렷하고, 감마는 float 반올림 안; 전에는 4096칸 표의 가장 가까운 칸이라 이산 0.54단계, 감마 7.8e-4). SVG를 열 때 다시 칠하기(recolor)도 17³ LUT로 굽지 않고 같은 `layer:svg-filter` 단계(`recolorMarkup`)입니다. linearRGB와 sRGB 사이를 오갈 때는 자르지 않습니다(RT-124): 0 아래는 거울로, 1 위는 같은 식을 이어서(`render/gpu/planes.ts`의 다리와 같은 홀함수 곡선). 노출을 올린 하이라이트와 P3 색이 그대로 돌아옵니다. 합성·섞기·회선 같은 몇몇 프리미티브는 SVG 규격대로 결과를 0–1로 자릅니다.
  - **dodge**(GPU는 정확한 값과 0.0002단계): 옛 쪽은 붓질마다 바이트로 반올림해 겹친 붓질에서 쌓입니다(브라우저 숫자는 G3가 찍음). 벤치의 GPU 쪽은 이제 레이어의 그림을 입력 위에 그 레이어의 불투명도·블렌드로 얹어 견줍니다(옛 단계처럼; 오버레이는 늘).
  - 옛 쪽의 반 단계: `applyBakedRgb`도 반올림하는 `Uint8ClampedArray`에 넣기 전에 0.5를 더합니다(평활화·노이즈 감소와 같은 버그). 이 묶음에서는 고치지 않았습니다.
- 원근·워프로 그리기(`render/resample.ts`의 `drawMesh`: 이미지·판의 원근과 워프, 휜 글자): 옛 쪽은 알파를 곱할 때(`premultiply`, 127을 더해 255로 나눔)와 절반 크기를 만들 때(`mipLevels`, 2를 더해 4로 나눔)마다 반 단계를 더한 다음 다시 반올림해 밝은 쪽으로 치우칩니다. 같은 그리기를 float로 한 값(`render/exact.ts`의 `exactMapped`)과 견주면(CPU에서 잼):
  - 알파 128인 회색 100이 같은 크기에서 102, 4배 줄이면 104로 나옵니다. 정확한 값은 100입니다(곱하면 50.2 → 옛 쪽 51).
  - 사진을 8배 줄이면 평균 1.5단계(최대 2.5) 밝고, 2배는 평균 0.5단계입니다.
  - 평평한 회색은 홀수 단계(37, 101)가 줄이면 1단계 밝아지고, 짝수 단계는 그대로입니다(101 → 절반 크기 101.5 → 짝수 쪽 반올림 102).
  - GPU(`render/gpu/resample.ts`)는 같은 그리기를 float로 하고 그 값과 0.006단계 안입니다. 그래서 놓기(parity의 `placement`)는 옛 결과가 아니라 정확한 값과 견줍니다(1/4096 안). 옛 쪽은 원근을 줄일 때 캔버스로 먼저 작게 그리고, 원근이 없을 때는 캔버스의 `drawImage`(high)로 그리므로 그 숫자도 알림으로만 남깁니다.
- **hue**(RT-93, 옛 결과와 시험 값 7.06단계; GPU는 정확한 값과 1/4096 안, 원래 크기와 반 크기): 옛 쪽은 HSL의 1을 넘게 올린 채도를 sRGB 밖에서 바이트로 자릅니다. GPU는 그 색을 남겨(G2: 다시 내리면 돌아옴) 옛 결과와 견줄 수 없습니다. 예전에는 sRGB 밖 픽셀을 빼고 견줬는데(`LEAVES_SRGB`), 이제 `layers/hue/color.ts`의 `hueColor`(셰이더의 `WGSL_HSL`과 같은 수식, float64)와 견줍니다(바꾸기·채도 100·색 입히기·밝기 넷).
- **displace**(옛 결과와 188단계, 반 크기 186; GPU는 정확한 값과 1/4096 안): 옛 쪽은 부드럽게 하고 늘린 지도를 바이트로 반올림하고(가운데로 두면 0–255로 자르고) 작은 사본으로 흐립니다. 시험 값의 257 %에서 지도의 한 단계는 픽셀을 2.57 px 옮기므로 그림의 단단한 가장자리마다 크게 다릅니다(296k 픽셀). 정확한 값은 둘로 나눠 봅니다: 지도(`displace map n`, 부드럽게 하고 늘린 빛, `exactDisplaceLights`)와 GPU가 만든 지도로 옮긴 결과(`displace n`, `exactDisplacedBy`). 지도 안 float 반올림 0.005단계도 2.57배가 되어 단단한 가장자리에서 한 단계를 넘기 때문입니다(한 번에 견줄 때 0.53단계).
- 기하 레이어의 정확한 값(RT-104·105): 모든 `OLD_IS_WRONG` 레이어를 원래 크기와 미리보기(반 크기, 배율 0.5: 픽셀로 받는 크기에 배율을 곱함)에서 두 가지 넘는 값으로 봅니다(`… at half`). canvas(캔버스 크기, 기준 위치·반투명 색 셋)와 trim(투명한 테두리를 두른 사진에서 셋)도 정확한 값과 견줍니다. transform의 Fill은 기울인 그림의 바이트에서 PatchMatch로 모서리를 찾는데, 그 찾기는 어느 한 단계의 차이로도 다른 곳을 고르므로 정확한 값도 GPU가 찾은 바로 그 바이트(`fillBytesOf`)에서 찾고 색까지 견줍니다(전에는 색이 NaN이라 알파만 봄). 픽셀화(Pixelated) 리사이즈는 새 픽셀의 가운데가 두 픽셀 사이 선에 떨어지면(예: 12.8 + 12.5 × 1.536 = 32) float32의 반올림에 따라 어느 쪽도 되므로 그 픽셀은 견주지 않습니다.
- **bitmap**·**image**(G3의 `OLD_IS_WRONG`): 옛 쪽은 옮기거나 키운 그림을 캔버스의 `drawImage` 보간(high)으로 그립니다. GPU는 바이큐빅(`mappedPicture`, 원근·워프는 `drawMesh`와 같은 그물)이고 `exact-layers`의 다섯 가지씩이 정확한 값(`exactMapped`)과 1/4096 안인지 봅니다.
- **instance**·**repeat**·**video**(G3의 `OLD_IS_WRONG`, 2026-10-25 WP7; G3 표에서 59.05·15.85·45.32단계): 옛 쪽은 사본(인스턴스가 다시 그리는 레이어, 반복의 사본마다, 비디오의 프레임)을 캔버스의 `drawImage` 보간(high)으로 옮기고 돌립니다. GPU는 bitmap·image·transform처럼 포토샵의 바이큐빅(`mappedPicture`)이고, `exact-layers`에서 같은 그물을 float로 한 값(`exactMapped`)과 원래 크기·반 크기 모두 1/4096 안인지 봅니다(instance 다섯, repeat 넷, video 셋; 위 §5 P7의 WP7).
  - instance의 정확한 값은 처음에 0.41–0.48단계 떨어졌습니다. 정확한 값이 다른 레이어를 `getImageData`의 바이트로 읽었기 때문입니다: 그 레이어는 알파 0.85(217)의 반투명한 상자라 캔버스가 곱한 바이트로 지니고, GPU는 그것을 반올림하지 않고 나눈 곧은 색으로 받는데(`pictureOfBitmap`), `getImageData`는 곧은 색을 다시 바이트로 반올림해 반 단계 × 0.85까지 어긋납니다. 이제 정확한 값도 GPU가 받는 그대로(`floatsOf(pictureOfBitmap(…))`) 읽습니다(`bench-exact-copies.ts`의 `layerFloats`). repeat의 입력은 불투명한 사진이라 그대로 맞았습니다.
- **dimension**·**graph**(G3의 `OLD_IS_WRONG`, G3 표의 1536 × 1024에서 61.23·22.4단계, 반 크기 59.72·18.6): 옛 쪽은 모든 표시를 그림 크기의 캔버스 하나에 그립니다. 위 "잎의 획"처럼 Chrome의 GPU 캔버스는 경로의 가장자리 픽셀을 그 샘플로, 캔버스 크기에 따라 다르게 그립니다. 치수에는 화살촉의 뾰족한 끝이, 그래프에는 막대·선과 글자의 윤곽(시험 글꼴의 상자 글자, 여러 하위 경로의 한 경로)이 있습니다. GPU는 같은 표시를 덮음의 캔버스에 그려 float로 얹습니다. 같은 이유의 도형·경로·별은 512 × 384의 `drawing` 시험에서는 1단계 안이고, 그 크기의 캔버스는 다르게 그립니다. `exact-layers`의 dimension 셋·graph 셋이 GPU가 같은 덮음을 float로 얹은 값(`drawing-exact.ts`)과 1/4096 안인지 봅니다. 그리고 `8-bit on the CPU …`이 옛 쪽과 정확한 값을 모든 캔버스를 CPU(`drawOnCpu`, `willReadFrequently`)에서 그려 다시 잽니다. 한 래스터라이저로 그리면 남는 것은 덮음을 얹는 법뿐입니다.
  - 잰 값(2026-10-25): dimension 0.8·0.5·0.5단계로 까닭이 맞습니다. graph는 2.33·2.25·2.27단계로 22단계의 대부분이 래스터였고, 남은 2.3단계는 옛 쪽이 색 있는 표시(막대 #색, 격자 #d9d9d9, 글자 #333333)를 얹을 때마다 가장자리 픽셀의 곱한 색과 알파를 바이트로 반올림하고 그 캔버스를 75 %로 그림에 얹을 때 또 반올림하는 것입니다(위 "반투명한 곳의 바이트", 표시마다 쌓임). 치수의 표시는 검정이라 곱한 색이 늘 0이어서 색의 반올림이 없고 알파의 것만 남아 1단계 아래입니다. GPU 쪽은 같은 덮음을 float로 얹은 정확한 값과 1/4096 안이므로(위) 남은 차이는 옛 쪽의 바이트입니다.
- **symbols**(G3의 `OLD_IS_WRONG`, 1.67단계, 반 크기 1.75; CPU에서 그려 1.87·2.0): 옛 쪽은 반투명한 사본(70 %, 색조)을 캔버스 하나에 곱한 바이트로 얹고, 그 캔버스를 그림에 얹을 때 또 반올림합니다(위 "반투명한 곳의 바이트"). GPU는 사본마다의 덮음을 float로 얹습니다. `exact-layers`의 symbols 둘이 정확한 값과 1/4096 안인지 봅니다.
  - 그 정확한 값은 처음에 0.49단계 떨어졌습니다. instance와 같은 까닭입니다: 사본은 덮음의 캔버스가 지닌 그림 그대로 얹히는데(`DrawSink.picture`), GPU는 그 곱한 바이트를 반올림하지 않고 나눈 곧은 색으로 받고 정확한 값(`drawing-exact.ts`의 `picture`)은 `getImageData`가 다시 바이트로 반올림한 곧은 색을 읽었습니다. 이제 정확한 값은 곧은 바이트에 알파를 곱해 캔버스가 지닌 곱한 바이트를 되찾고(알파가 255 아래라 반올림이 반 단계 안이므로 늘 되찾음, Vitest `straight-as-held.test.ts`) 그것을 나눕니다(`straightAsHeld`).
- **gallery**(G3의 `OLD_IS_WRONG`, 2026-10-25; 브라우저 숫자는 E2E가 찍음): 옛 쪽은 효과의 단계마다 바이트로 반올림합니다: 유화, 블러의 통과마다, 가장자리, 모션 블러, 변위 지도. 가장자리는 Sobel이라 그 앞의 반올림을 키우고, 포스터라이즈는 반올림한 칠이 한 칸을 넘게 합니다. 시험 그림(97 × 71, 벤치 값과 크기 3의 두 설정 중 큰 쪽, Vitest로 잼)에서 바이트와 float의 반올림이 드라이 브러시 32단계, 잉크 윤곽·유리·흩뿌린 획 5, 빛나는 가장자리·바다 물결 4, 수채화·물감 바르기·강조된 가장자리 3, 포스터 가장자리·문지르기·밑칠·수묵화 2단계 다르고, 그 밖은 1단계 안(한 번 담는 22개는 0)입니다. GPU는 같은 함수를 float로 돌리므로 `exact-layers`에서 그 float 값(`exactGallery`)과 견줍니다.
- **paint**(G3의 `OLD_IS_WRONG`, 2.22단계, 반 크기 1.97): 아래 "붓".
- 그리기 레이어의 덮음 하나로 다른 곳(G3 `drawing`의 `DRAWN_OTHERWISE`: 정확한 값과만 견주고 옛 숫자는 알림):
  - **글자 그림자**: 캔버스는 호출마다 그림자를 그 글자 바로 밑에 그려, 뒤에 그린 줄·조각의 그림자가 앞의 글자 위에 떨어집니다(포토샵의 레이어 그림자는 글자 전체 밑에 한 번). 또 캔버스 자신의 블러입니다. GPU는 모든 글자의 덮음을 한 번 흐려 그 밑에 깝니다.
  - **휜 글자**: 위의 `drawMesh`의 반 단계(옛 쪽은 평평한 글자를 8비트로 곱하고 절반으로 줄임).
  - **혼합 브러시**: 옛 쪽은 자국마다 바이트로 반올림하고 다음 자국이 그 반올림을 집어 올립니다.
  - **그라디언트**(선형 1.42, 원형 1.55, 투명한 끝 1.76, 그라디언트 획 1.66, 글자의 그라디언트와 곱하기 획 2.07단계): Chrome의 캔버스는 그라디언트를 디더링합니다(0에서 16까지의 가로 램프에서 줄마다 한 단계가 반 칸씩 어긋남). 차이의 부호가 줄·칸마다 바뀌고 평균이 0에 가깝습니다. GPU는 계산한 그대로 매끄럽게 칠합니다. 획과 곱하기 획은 또 제 캔버스에 그려 바이트로 다시 얹습니다.
  - **반투명한 곳의 바이트**(선 1.07, 바깥쪽 점선 획 1.06, 모양새의 곱하기 획과 뒤의 칠 1.39, 반투명한 상자 위의 두 줄 글자 1.61단계): 옛 쪽의 캔버스는 반투명한 픽셀의 색을 알파를 곱한 바이트로 지니고 얹을 때마다 다시 반올림합니다. 예: 선의 가장자리(덮음 214/255)에서 옛 캔버스는 곱한 색과 알파를 덮음에서 따로 반올림해(파랑 108, 알파 214) 얹은 결과가 131, 덮음대로 계산하면 129.9. 바깥쪽 획은 제 캔버스, 모양새 항목은 항목마다 제 캔버스를 거쳐 한 번 더 반올림합니다.
  - **붓**(보통 선·부드러운 선·점·반투명·지우개 2.49, 지터 붓 1.3, 붓의 섞기와 지우개 1.56, 샘플 팁 1.35, 질감·노이즈·이중 팁·젖은 가장자리 1.2, 방사 대칭 1.19단계; 레이어로는 G3 `OLD_IS_WRONG`의 **paint**, 원래 크기 2.22, 반 크기 1.97): 옛 쪽은 붓 획을 바이트에 얹고(`layStroke`, 알파 0.7을 178로) 캔버스가 그것을 곱한 바이트로 다시 지녀 그림에 얹을 때 또 반올림합니다(지터 붓의 가장자리에서 1.3). 부드러운 선은 색을 곱한 바이트로 흐려, 시그마 7.7 px의 선에서 알파가 흐리지 않은 덮음에 정확한 가우스를 건 값(78.7, 46.8, 91.6, 160.8, 23.3)을 내린 값(78, 46, 91, 160, 23)이고 그 알파 78에서 곧은 빨강이 224 대신 229입니다. GPU는 같은 덮음에 색을 float로 얹고 `exact-layers`의 `paint 0–2`(그 밖의 획·섞기·지우개, 부드러운 선)가 정확한 값과 1/4096 안인지 봅니다.
  - **패턴**(12.77단계, 188 픽셀 중 127이 가장자리): Chrome의 GPU 캔버스는 가장자리 픽셀을 그 안의 샘플로 그려, 패턴을 픽셀의 가운데가 아니라 덮인 샘플이 있는 곳에서 읽습니다. 같은 호출을 CPU 캔버스로 그리면 GPU 엔진처럼 가운데에서 읽어 그 값과 곱한 색으로 1단계 안입니다. 6 px 체커의 가장자리에서는 GPU 캔버스 쪽이 16배로 그려 평균한 값에 더 가깝습니다(가장자리 픽셀이 덮인 곳의 칠을 평균하는 것은 아직 없음). 안쪽 픽셀은 1.16단계 안.
  - **잎의 획**(뒤집고 돌린 잎, 2 px 획의 뾰족한 끝 한 픽셀 36.14단계): Chrome의 GPU 캔버스는 같은 호출의 그 픽셀을 캔버스의 크기에 따라 다르게 그립니다(512 × 384·400 × 384·256 × 256에서 다 덮음, 1024 × 1024·600 × 384·덮음의 캔버스에서 0.75). 16배로 그려 평균한 참값은 0.63입니다.
  - **자유형 그라디언트**(몇 점·돌림 1.62, 선·기울임 1.46, 반투명한 점 1.89, 300개의 가까운 점 113.65단계): 옛 쪽은 칠을 긴 변 256 px 격자(이 상자에서 256 × 175, 256 × 192)에서 바이트로 셈하고 캔버스의 smoothing(high)으로 늘려, 캔버스에 곱한 바이트로 지닌 채 얹습니다. 격자의 바이트를 칸 사이에서 쌍선형으로 읽기만 해도 정확한 값과 0.9–0.99단계이고 나머지는 캔버스의 늘림과 얹을 때의 반올림입니다. 300개의 가까운 점(퍼짐 0–8, 약 9 px 간격)에서는 격자 한 칸이 상자의 1.8 px라 점 사이의 무늬를 잃어, 격자를 반올림 없이 읽어도 상자의 11%가 1단계를 넘고 가장 큰 차이는 134.6단계입니다. GPU는 픽셀마다 셈해 정확한 값과 0.01단계 안입니다.
  - 그 밖(도형·칠 위의 안쪽 획·경로·글자·자동 마스크, 14가지)은 옛 결과와 1단계 안이어야 합니다. 반투명한 색의 글자가 겹치는 곳은 GPU가 한 덮음으로 얹어(겹친 글자가 두 번 칠해지지 않음, 포토샵처럼) 옛 쪽과 다를 수 있습니다.
- 마스크의 부드러운 가장자리: 옛 쪽은 블러와 같은 `blurCanvas`라 시그마 4를 넘으면 작은 사본을 흐려 키웁니다(위의 블러). GPU는 마스크도 `blurPicture`로 흐립니다.
- 리터치·합성 묶음(2026-10-25). 숫자는 브라우저(Chromium, Metal) 하네스의 512 × 384이고, GPU 쪽은 모두 같은 수식·붓질·풀이를 CPU에서 float로 한 값과 0단계입니다(원래·반 크기). 시험 그림은 두 엔진이 같은 색에서 시작하도록 바이트(`getImageData`)로 만듭니다(비트맵의 반투명 가장자리는 GPU 쪽에 바이트가 아닌 곧은 색이 남음).
  - **apply-image**(다른 사진을 늘릴 때 4.35단계, 이 사진의 채널은 0–0.91): 옛 쪽은 다른 사진을 캔버스의 smoothing으로 늘립니다. GPU는 포토샵의 바이큐빅(`sizedPicture`)입니다. 늘림을 `stretchedPicture`로 하면 가장자리가 흐려 40단계 달랐습니다. collage·resize와 같은 이유입니다.
  - **match**(2.68단계, 다른 두 값 0.55·0.62): 옛 쪽은 색을 셀 사본을 캔버스로 줄여 만들어(칸의 평균이 아니라 몇 픽셀을 읽음) 통계가 다릅니다. GPU는 면적 평균입니다. 캔버스 사본의 수식을 흉내 내면 옛 결과와 0.57단계라 차이는 사본에서 옵니다. 바이큐빅 사본은 4.91단계로 더 멀어 고르지 않았습니다.
  - **harmonize**(4.95단계, 다른 두 값 0.83·0.84): 옛 쪽은 맞춘 색을 슬라이더 전에 바이트로 자릅니다. 그 자르기를 흉내 내면 1.35단계입니다. GPU는 Oklab에서 맞추고 밀어 사이에 RGB를 거치지 않습니다(거치면 0–1 밖에서 1.59단계 흔들림).
  - 0–1 밖 색 레이어의 정확한 값(apply-image·match·harmonize, `exact bright …`): 하양 훨씬 위나 sRGB 밖의 색은 Oklab의 원뿔 하나가 0에 가까워 세제곱근이 가파르므로, float64 수식 자체가 입력을 3e-7 옮기면 0.14·1.03단계 움직입니다. 그래서 입력의 채널마다 float 엔진의 반올림(±16 ULP, WGSL `pow`가 허락하는 오차)만큼 옮겨 결과가 기준의 절반(1/8192)보다 움직이는 색은 어느 float 엔진도 쥘 수 없는 값으로 보고 견주지 않습니다(`steadyExact`, 그 몫 `… unsteady`가 0.1% 아래인지 시험이 봄; 지금 0.074% 아래). 기준(255/4096)은 그대로이고 나머지 색은 0.03단계 안입니다. 픽셀화 리사이즈의 경계(float 반올림이 픽셀을 정함)와 같은 방식입니다.
  - **clone**(1.26–1.43단계): 옛 쪽은 복사하고 칠한 것을 캔버스마다 바이트로 반올림해 붓질이 겹치면 쌓입니다. 차이는 반올림뿐이고 1.4단계라, 넣을지는 G3 숫자를 보고 다시 볼 수 있습니다(지금 `OLD_IS_WRONG`).
  - **heal**(22.06·11.13단계, 다른 값 1.36): 옛 쪽은 힐한 패치를 하양 위에서 바이트로 자른 뒤 붓으로 칠합니다. GPU는 284단계까지 남깁니다(G2).
  - **patch**(2.63–10.92단계): 옛 쪽은 영역의 부드러운 가장자리를 8비트 블러로 만들어 마스크가 4–5.4 알파 단계 다르고, 채우기의 찾기(PatchMatch)가 바이트에서 다른 길로 갑니다. 힐한 값도 heal처럼 자릅니다.
  - **stack**(G3 표 53.5단계, 반 크기 110.6; 같은 크기의 샷 0–0.5, 3/4 크기의 샷 56): 옛 쪽은 크기가 다른 샷을 캔버스의 smoothing으로 맞춥니다. GPU는 바이큐빅이고, 맞춘 샷이 다르니 정렬도 조금 다릅니다.
  - **panorama**(같은 높이의 샷 0단계, 3/4 높이의 샷 255단계: 평균 0.56, 10%의 픽셀이 1단계 넘음): 옛 쪽은 높이가 다른 샷을 캔버스로 맞춥니다. 캔버스로 맞춘 샷을 GPU의 float 길에 넣으면 옛 결과와 0.5단계이므로 차이는 맞추기에서 옵니다(바이큐빅과 캔버스는 가장자리에서 25.6단계). 그 차이가 찾은 자리를 0.06 px(배율 0.0009) 옮겨 단단한 가장자리에서 크게 다릅니다. 어느 쪽 자리도 참 자리(307 px, 배율 1)에 더 가깝지 않습니다(캔버스 306.14 px·0.9899, 바이큐빅 306.08 px·0.9890). G3 표의 기본값에는 다른 샷이 없어 두 엔진 모두 사진을 그대로 두므로(0단계) 파노라마는 `merge` 시험이 봅니다.
- 모델 묶음(2026-10-25). 숫자는 아직 재지 않았고 아래는 코드에서 본 까닭입니다(메인 세션의 G3가 찍음). 모델의 답은 두 엔진이 같은 대역에서 받으므로 차이는 모두 그 둘레에서 옵니다.
  - **cutout**: 옛 쪽은 모델의 격자를 바이트로 반올림한 캔버스에 그려 캔버스의 smoothing으로 늘리고(GPU는 격자를 픽셀 가운데에서 float로 쌍선형), 다듬기·가장자리 곡선 뒤에 알파를 바이트로 반올림하며, 그림자를 블러(`blurCanvas`: 시그마 4를 넘으면 작은 사본을 흐려 키움)로 흐리고 소수 픽셀 자리에 그립니다. 벤치의 그림자 블러는 110 px쯤입니다. GPU는 같은 그림자 모양을 정수 자리의 캔버스에 그려(`shadowCoverage`) float로 흐립니다.
  - **framing**: 옛 쪽은 사진을 소수 픽셀 자리(벤치에서 x 360.73, y 232.7)에 그려 캔버스가 smoothing으로 다시 뽑습니다(사진 전체가 반 픽셀 흐려짐). GPU는 정수 픽셀에 놓습니다(위 §5).
  - **upscale**: 옛 쪽은 모델의 타일을 바이트로 반올림하고, 겹친 곳을 섞어 다시 반올림합니다. 미리보기(배율 1 아래)는 캔버스의 smoothing으로 키웁니다(GPU는 포토샵의 바이큐빅, resize·collage와 같은 이유).
  - **denoise**: 옛 쪽은 타일마다 바이트로 반올림하고 겹친 곳을 섞어 다시 반올림해 2단계까지 다릅니다(Vitest `test/core/tiles.test.ts`: 바이트와 반올림하지 않은 단계가 1.24단계).
  - **inpaint**: 옛 쪽은 바이트에서 채웁니다(PatchMatch가 다른 길로 갈 수 있음, 패치와 같음). Remove는 512 칸 사본과 되돌림을 캔버스의 smoothing으로 합니다(GPU는 바이큐빅). 구멍을 512 칸에 옮길 때 옛 쪽은 캔버스의 smoothing이 닿는 칸, GPU는 구멍의 픽셀이 닿는 모든 칸입니다(`holeOnSquare`).
  - **decontaminate**(2026-10-25 잼: 레이어 단계 139.8단계, `models`의 두 경우 182.9·15.9단계, 정확한 값과는 4096분의 255 안): 옛 쪽은 마스크를 바이트로 반올림하고, 반 단계 아래는 보이지 않는 것이라 다시 칠하지 않으며 그 바로 위는 거의 다 칠합니다. 그래서 float 마스크와 1단계 다른 가장 바깥 반 단계의 픽셀이 다 칠해지거나 전혀 안 칠해집니다(`bench-parts.ts`의 바이트 마스크에서는 1단계 안). 정확한 값(`exact.ts`의 `exactDecontaminated`)은 float 마스크를 바이트의 자리에서 자릅니다: 반 단계 아래는 0, `INSIDE`의 반 단계 아래부터는 다 보임. GPU의 `decontaminatedPicture`와 같습니다.
  - 1단계 안이어야 하는 것: matting(불투명한 사진에서는 하는 일이 없음; 반투명한 누끼에서 정확한 값과 견줌), face(피부를 바이트로 반올림한 뒤 바이트에서 휨: 반올림 둘로 1단계까지), body(0.5단계).

### G1·G2 시험이 짚은 GPU 쪽 할 일

`engine/high-bit.spec.ts`의 G1·G2는 저장한 16비트 파일을 같은 체인의 float64 계산과 1/4096로 견줍니다(색 있는 16비트 램프, 문턱의 단계 모두: G1 노출 −3 → +3·가파른 곡선·레벨·색조/채도·색 균형(광도 유지)·33³ LUT(float32 에셋, 아핀 색 섞기라 3선형 보간이 정확)·그라디언트 맵, G2 노출 +3 → (곧은 곡선으로 올렸다 내리기·레벨의 감마·레벨의 흰 점과 출력 흰 점·채도 올렸다 내리기) → −3: 사이의 레이어가 모두 하양을 넘는 값을 받음, RT-138; 전에는 노출 둘이 먼저 돌아와 0–1만 받았음). 8비트 엔진에서는 평균 차이가 0 가까이(기준식이 맞음)이고 가장 큰 차이가 2.7단계(G1)·156단계(G2)라 실패합니다. GPU 쪽에서 짚은 색조/채도의 채도가 1에서 잘리던 것은 고침(388b350b).

