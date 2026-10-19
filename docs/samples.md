# 샘플: Claude가 desktop 앱에서 실제로 만든 기록 (2026-10-19)

웹(사이트)의 샘플 리플레이(디자인 캔버스 902, `/samples/<id>`)에 나오는 것은 **에이전트가 desktop 앱에서 실제로 한 일**입니다(사용자, 2026-10-19). 요청 하나를 받아 사진을 보고, 단계마다 도구를 하나 부르고, `check`로 확인하고 고친 것까지 그대로 남깁니다. 미리 짠 결과를 단계로 쪼갠 것이 아닙니다. 웹은 엔진을 불러오지 않고 미리 그린 단계 그림과 말·도구를 보여 줍니다.

## 기록하는 법

1. desktop 앱을 빌드합니다: `pnpm --filter @photo/desktop build`.
2. 세션을 엽니다(샌드박스 밖, VS Code에서는 `ELECTRON_RUN_AS_NODE`를 지움):
   `env -u ELECTRON_RUN_AS_NODE pnpm --filter @photo/desktop exec playwright test -c samples/playwright.config.ts`
   앱이 새 데이터 폴더로 뜨고 "Claude Code"가 Make changes로 짝지어지며, `apps/desktop/samples/out/files`를 쓸 수 있게 됩니다. 접속 정보는 `out/session.json`. `out/stop` 파일을 만들면 세션이 끝납니다.
3. 원본 사진을 `out/files`에 둡니다(출처는 `../assets/CREDITS.md`).
4. 에이전트(Claude Code)가 `apps/desktop/samples/photo.mjs`로 일합니다:
   - `call <tool> [json]`: 그냥 부름(읽기, 둘러보기). 그림은 파일로 저장되고 경로가 나옴.
   - `begin <sample> --request "…"`: 샘플의 기록을 시작.
   - `step <sample> --name "…" --say "…" <tool> [json]`: 한 단계. 부른 뒤 사진 전체를 긴 변 1080 px로 그려 `steps/NN`에 두고 `replay.json`에 이름·말·도구·인자를 더함. 실패한 호출은 기록하지 않음.
   - `drop <sample>`: 마지막 단계의 기록을 지움(앱의 편집은 `undo`로 따로).
5. 결과는 `out/samples/<sample>/`(`replay.json`, `steps/`)이고 gitignore입니다. `replay.json`의 인자에는 이 기기의 경로가 들어 있으므로 그대로 싣지 않습니다.
6. 웹에 싣기: 단계 그림을 `../assets/photo/replays/<sample>/NN.webp`로 복사하고, 이름·말·도구와 마지막 그림의 크기·가장 넓은 단계의 비율을 사이트의 `packages/site/src/entities/sample/model/samples.ts`에 `msg()`로 적고, 한국어를 `locale-ko/src/site.ts`에 더합니다. 개발 서버는 체크아웃의 그림을 바로 보여 주고, 배포 전에 `pnpm assets:publish`로 올립니다(사람이 정할 때만).
7. 세션은 `out/stop`을 만들면 끝납니다. 창의 콘솔 오류·경고는 세션 출력에 나옵니다. 내보낸 파일(`export`)은 `out/look`에 저장됩니다.

## 원칙

- 단계 하나에 동작 하나. 말(`say`)은 그 단계에서 한 일과 이유를 한 문장으로, 사람에게 하는 말로.
- `check`로 본 것과 그래서 고친 것도 단계입니다.
- 말은 한 단계에서 한 일만 말합니다. 고쳐 쓴 말은 사람이 읽기 전에 바로잡을 수 있지만, 한 일을 바꾸지는 않습니다.
- 사진이 기기를 떠나는 것은 AI가 볼 때뿐이라는 원칙 그대로: 기록하는 에이전트가 사진을 보는 것은 이 세션 안의 일입니다.
