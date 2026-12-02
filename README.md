# 행복쑥쑥 🌱

부부 2명이 초대코드로 연결해 사진과 메모를 함께 저장하는 모바일 PWA입니다.

## 현재 구현
- 이메일/비밀번호 회원가입 및 로그인
- 가족 공간 생성 및 8자리 초대코드 참여 (최대 2명)
- 비공개 Supabase Storage에 사진 업로드
- 가족 메모 작성/수정/삭제
- 사진·메모 가족 공간 단위 조회
- Realtime 변경 구독 및 화면 갱신
- PWA manifest 및 service worker

## 1. Supabase 프로젝트 만들기
1. https://supabase.com 에서 새 프로젝트를 생성합니다.
2. 최초 설정 시 `supabase/schema.sql`을 실행합니다. 이미 기존 테이블과 Storage 정책을 만들었다면 중복 실행하지 마세요.
3. 이번 연결 버전에서는 SQL Editor에서 `supabase/family-functions-fix.sql`을 별도로 실행해 가족 생성·초대 함수의 테이블 구조를 맞춥니다.
4. Project Settings > API에서 Project URL과 Publishable key를 복사합니다.
5. `app.js` 맨 위의 `SUPABASE_URL`, `SUPABASE_ANON_KEY`를 실제 값으로 바꿉니다.
   - `service_role` 키는 절대 브라우저 코드에 넣지 마세요.
6. Authentication > Providers에서 Email 로그인을 활성화합니다.
7. 가입 후 이메일 인증을 완료하도록 설정합니다.
8. Authentication > URL Configuration의 Site URL 및 Redirect URLs는 HTTPS 배포 주소가 정해진 뒤 설정합니다.
9. Database > Replication에서 `public.memories` 테이블의 Realtime을 활성화합니다.

## 2. 실행 및 배포
정적 호스팅에 프로젝트 파일 전체를 올리면 됩니다. 예: Netlify, Vercel 또는 GitHub Pages.
- `index.html`을 파일 더블클릭(file://)으로 열지 마세요. HTTPS 또는 localhost에서 실행해야 합니다.
- Netlify: 폴더를 사이트로 배포하면 됩니다.
- 배포 후 HTTPS 주소를 휴대폰 브라우저에서 열고 '홈 화면에 추가'를 선택합니다.

## 3. 부부 연결
1. 남편 계정으로 가입·로그인 → '가족 공간 만들기'
2. 가족 메뉴에서 8자리 초대코드 복사
3. 아내도 별도 계정으로 가입·로그인
4. 초대코드 입력 → 같은 가족 공간에서 사진과 메모 공유

## 주의
- 사진은 가족 공간의 비공개 Storage에 저장되며 화면에서는 1시간짜리 서명 URL을 사용합니다.
- 현재 사진 업로드 제한은 파일당 10MB입니다.
- 앱 코드의 Supabase Publishable key는 공개 클라이언트 키이며, 실제 보안은 RLS 정책이 담당합니다.
- 이 앱은 초기 MVP입니다. 운영 전에는 초대코드 만료/재발급, 계정 복구, 이미지 압축, 삭제 확인·감사로그, 접근성 및 iOS 기기별 테스트를 추가 검증하세요.
- 가족 기록은 민감한 개인 자료일 수 있으므로 강력한 비밀번호와 이메일 계정 보호를 권장합니다.
