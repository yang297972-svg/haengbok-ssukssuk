// 행복쑥쑥 - Supabase 연동 PWA
// Supabase 프로젝트 연결 정보
const SUPABASE_URL = "https://qmjtaznzlxxeaptzmtmo.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_NmMZA4ntiQBkPQMHGSdUww_7KYyIsrN";

const configured = SUPABASE_URL.startsWith("https://") && !SUPABASE_ANON_KEY.includes("YOUR_");
const sb = configured ? window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY) : null;

let currentUser = null;
let familyId = null;
let familyCode = null;
let channel = null;
let channelFamilyId = null;

let notesCache = [];
let photosCache = [];
let messagesCache = [];

const $ = id => document.getElementById(id);

const toast = msg => {
  $("toast").textContent = msg;
  $("toast").classList.remove("hidden");
  setTimeout(() => $("toast").classList.add("hidden"), 2600);
};

const dateText = d => new Date(d).toLocaleDateString("ko-KR", {
  year: "numeric",
  month: "long",
  day: "numeric"
});

const escapeHtml = s => String(s ?? "").replace(/[&<>"']/g, c => ({
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;"
}[c]));

function showAuth() {
  $("auth").classList.remove("hidden");
  $("main").classList.add("hidden");
  $("bottomNav").classList.add("hidden");
}

function showMain() {
  $("auth").classList.add("hidden");
  $("main").classList.remove("hidden");
  $("bottomNav").classList.remove("hidden");
}

function go(name) {
  document.querySelectorAll(".view").forEach(v => v.classList.remove("active"));

  const target = $(name + "View");
  if (target) target.classList.add("active");

  document.querySelectorAll(".nav button").forEach(b =>
    b.classList.toggle("active", b.dataset.go === name)
  );

  if (name === "photos") loadPhotos();
  if (name === "notes") loadNotes();
  if (name === "timeline") loadTimeline();
  if (name === "family") loadFamily();
  if (name === "chat") loadMessages();
}

document.querySelectorAll("[data-go]").forEach(b =>
  b.addEventListener("click", () => go(b.dataset.go))
);

$("today").textContent = new Date().toLocaleDateString("ko-KR", {
  year: "numeric",
  month: "long",
  day: "numeric",
  weekday: "long"
});

async function requireClient() {
  if (!sb) {
    toast("먼저 README의 Supabase 설정을 완료해야 해요.");
    return false;
  }
  return true;
}

async function authAction(mode) {
  if (!await requireClient()) return;

  const email = $("email").value.trim();
  const password = $("password").value;

  if (!email || password.length < 6) {
    toast("이메일과 6자 이상 비밀번호를 입력해 주세요.");
    return;
  }

  const res = mode === "signup"
    ? await sb.auth.signUp({ email, password })
    : await sb.auth.signInWithPassword({ email, password });

  if (res.error) {
    toast(res.error.message);
    return;
  }

  if (mode === "signup" && !res.data.session) {
    toast("가입 확인 메일을 확인한 뒤 로그인해 주세요.");
    return;
  }

  toast(mode === "signup" ? "계정이 만들어졌어요." : "로그인했어요.");
  await boot();
}

$("signIn").onclick = () => authAction("login");
$("signUp").onclick = () => authAction("signup");

$("logout").onclick = async () => {
  if (channel) {
    await sb.removeChannel(channel);
    channel = null;
    channelFamilyId = null;
  }

  if (sb) await sb.auth.signOut();

  familyId = null;
  familyCode = null;
  currentUser = null;

  showAuth();
};

async function boot() {
  if (!sb) {
    showAuth();
    return;
  }

  const { data: { session } } = await sb.auth.getSession();

  if (!session) {
    showAuth();
    return;
  }

  currentUser = session.user;
  showMain();

  const { data: membership, error } = await sb
    .from("family_members")
    .select("family_id, families(id, invite_code)")
    .eq("user_id", currentUser.id)
    .maybeSingle();

  if (error) {
    toast(error.message);
    return;
  }

  if (!membership) {
    $("familySetup").classList.remove("hidden");
    $("homeView").classList.add("hidden");
    return;
  }

  familyId = membership.family_id;
  familyCode = membership.families.invite_code;

  $("familySetup").classList.add("hidden");
  $("homeView").classList.remove("hidden");

  subscribe();
  await refreshAll();
}

async function refreshAll() {
  await Promise.all([loadNotes(), loadPhotos()]);
  renderRecent();
}

async function createFamily() {
  const { data, error } = await sb.rpc("create_family", {
    p_name: "우리 가족"
  });

  if (error) {
    toast(error.message);
    return;
  }

  const result = Array.isArray(data) ? data[0] : data;

  if (!result?.family_id || !result?.invite_code) {
    toast("가족 공간 생성 결과를 확인하지 못했어요.");
    return;
  }

  familyId = result.family_id;
  familyCode = result.invite_code;

  $("familySetup").classList.add("hidden");
  $("homeView").classList.remove("hidden");

  subscribe();
  await loadFamily();

  toast("가족 공간을 만들었어요!");
}

async function joinFamily() {
  const code = $("joinCode").value.trim().toUpperCase();

  if (code.length !== 8) {
    toast("초대코드 8자리를 확인해 주세요.");
    return;
  }

  const { data, error } = await sb.rpc("join_family_by_code", {
    p_invite_code: code
  });

  if (error) {
    toast(error.message);
    return;
  }

  familyId = data;
  familyCode = code;

  $("familySetup").classList.add("hidden");
  $("homeView").classList.remove("hidden");

  subscribe();
  await refreshAll();

  toast("가족 공간에 참여했어요!");
}

$("createFamily").onclick = createFamily;
$("joinFamily").onclick = joinFamily;


// 실시간 연결

// 실시간 연결
function subscribe() {
  window.subscribeCount = (window.subscribeCount || 0) + 1;

  console.log("subscribe 호출 횟수:", window.subscribeCount);
  console.trace("subscribe 호출 경로");

  if (!familyId) return;

  // 같은 가족 공간에 이미 연결되어 있으면 재연결하지 않음
  if (channel && channelFamilyId === familyId) {
    console.log("이미 연결된 가족 채널:", familyId);
    return;
  }

  // 기존 채널이 있다면 종료
  if (channel) {
    console.log("기존 채널 종료:", channelFamilyId);
    sb.removeChannel(channel);
    channel = null;
    channelFamilyId = null;
  }

  channelFamilyId = familyId;

  console.log("가족 채널 연결 시도:", familyId);

  channel = sb.channel("family-" + familyId)
    .on("postgres_changes", {
      event: "*",
      schema: "public",
      table: "memories",
      filter: "family_id=eq." + familyId
    }, () => {
      console.log("메모 이벤트 수신");
      refreshAll();
    })
    .on("postgres_changes", {
      event: "INSERT",
      schema: "public",
      table: "messages",
      filter: "family_id=eq." + familyId
    }, payload => {
      console.log("메시지 이벤트 수신:", payload);
      loadMessages();
    })
    .subscribe((status, err) => {
      console.log("Realtime 상태:", status, err || "");

      if (status === "SUBSCRIBED") {
        toast("실시간 연결 성공");
      }

      if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
        toast("실시간 연결 실패: " + status);
      }
    });
}

function messageTime(d) {
  return new Date(d).toLocaleTimeString("ko-KR", {
    hour: "2-digit",
    minute: "2-digit"
  });
}

async function loadMessages() {
  if (!familyId) return;

  const { data, error } = await sb
    .from("messages")
    .select("id,user_id,body,created_at")
    .eq("family_id", familyId)
    .order("created_at", { ascending: true })
    .limit(300);

  if (error) {
    toast(error.message);
    return;
  }

  messagesCache = data || [];

  const list = $("chatList");

  list.innerHTML = messagesCache.length
    ? messagesCache.map(m => `
      <div class="chat-row ${m.user_id === currentUser.id ? "mine" : "theirs"}">
        <div class="chat-bubble">${escapeHtml(m.body)}</div>
        <div class="chat-meta">
          ${m.user_id === currentUser.id ? "나" : "배우자"} · ${messageTime(m.created_at)}
        </div>
      </div>
    `).join("")
    : '<div class="empty"><b>💬</b>아직 대화가 없어요. 첫 메시지를 남겨보세요.</div>';

 requestAnimationFrame(() => {
  list.scrollTop = list.scrollHeight;
});
}

async function sendMessage() {
  const body = $("chatInput").value.trim();

  if (!body) return;

  if (!familyId || !currentUser) {
    toast("가족 공간에 먼저 들어가 주세요.");
    return;
  }

  const btn = $("sendMessage");
  btn.disabled = true;

  const { error } = await sb.from("messages").insert({
    family_id: familyId,
    user_id: currentUser.id,
    body
  });

  btn.disabled = false;

  if (error) {
    toast(error.message);
    return;
  }

  $("chatInput").value = "";
  await loadMessages();
}

$("sendMessage").onclick = sendMessage;

$("chatInput").addEventListener("keydown", e => {
  if (e.key === "Enter" && !e.shiftKey) {
    e.preventDefault();
    sendMessage();
  }
});

async function loadFamily() {
  $("inviteCode").textContent = familyCode || "--------";

  const { data } = await sb
    .from("family_members")
    .select("user_id, created_at")
    .eq("family_id", familyId);

  $("memberList").innerHTML =
    "<b>참여 인원 " + (data?.length || 0) + "명</b><br>" +
    (data || []).map((m, i) =>
      `가족 구성원 ${i + 1} · ${m.user_id === currentUser.id ? "나" : "배우자"}`
    ).join("<br>");
}

$("copyCode").onclick = async () => {
  await navigator.clipboard.writeText(familyCode || "");
  toast("초대코드를 복사했어요.");
};

async function loadPhotos() {
  if (!familyId) return;

  const { data, error } = await sb
    .from("memories")
    .select("*")
    .eq("family_id", familyId)
    .eq("kind", "photo")
    .order("created_at", { ascending: false });

  if (error) {
    toast(error.message);
    return;
  }

  photosCache = data || [];

  const urls = await Promise.all(photosCache.map(async p => {
    const { data } = await sb.storage
      .from("family-photos")
      .createSignedUrl(p.storage_path, 3600);

    return data?.signedUrl || "";
  }));

  $("photoGrid").innerHTML = photosCache.length
    ? photosCache.map((p, i) => `
      <div class="photo-card">
        <img class="photo" src="${urls[i]}" alt="가족 사진">
        <p>${escapeHtml(p.title || "가족의 순간")}<br>${dateText(p.created_at)}</p>
        <div class="actions">
          <button data-delete="${p.id}">삭제</button>
        </div>
      </div>
    `).join("")
    : '<div class="empty" style="grid-column:1/-1"><b>📸</b>첫 번째 가족 사진을 저장해 보세요.</div>';

  $("photoGrid").querySelectorAll("[data-delete]").forEach(b =>
    b.onclick = () => deleteMemory(b.dataset.delete)
  );
}

$("uploadPhotos").onclick = async () => {
  const files = [...$("photoFile").files];

  if (!files.length) {
    toast("사진을 먼저 선택해 주세요.");
    return;
  }

  const btn = $("uploadPhotos");
  btn.disabled = true;
  btn.textContent = "저장 중...";

  let saved = 0;

  for (const file of files) {
    if (!file.type.startsWith("image/")) continue;

    const ext = (file.name.split(".").pop() || "jpg")
      .replace(/[^a-z0-9]/gi, "")
      .toLowerCase();

    const path = `${familyId}/${crypto.randomUUID()}.${ext}`;

    const up = await sb.storage
      .from("family-photos")
      .upload(path, file, {
        contentType: file.type,
        upsert: false
      });

    if (up.error) {
      toast(up.error.message);
      continue;
    }

    const ins = await sb.from("memories").insert({
      family_id: familyId,
      user_id: currentUser.id,
      kind: "photo",
      title: $("photoCaption").value.trim(),
      storage_path: path
    });

    if (ins.error) {
      await sb.storage.from("family-photos").remove([path]);
      toast(ins.error.message);
    } else {
      saved++;
    }
  }

  $("photoFile").value = "";
  $("photoCaption").value = "";
  btn.disabled = false;
  btn.textContent = "사진 저장하기";

  await loadPhotos();

  if (saved) {
    toast(`${saved}장의 사진을 가족 앨범에 저장했어요.`);
  }
};

async function saveNote() {
  const title = $("noteTitle").value.trim();
  const body = $("noteBody").value.trim();

  if (!body) {
    toast("메모 내용을 입력해 주세요.");
    return;
  }

  const { error } = await sb.from("memories").insert({
    family_id: familyId,
    user_id: currentUser.id,
    kind: "note",
    title: title || "우리의 메모",
    body
  });

  if (error) {
    toast(error.message);
    return;
  }

  $("noteTitle").value = "";
  $("noteBody").value = "";

  await loadNotes();
  toast("가족 메모를 공유했어요.");
}

$("saveNote").onclick = saveNote;

async function loadNotes() {
  if (!familyId) return;

  const { data, error } = await sb
    .from("memories")
    .select("*")
    .eq("family_id", familyId)
    .eq("kind", "note")
    .order("created_at", { ascending: false });

  if (error) {
    toast(error.message);
    return;
  }

  notesCache = data || [];

  $("noteList").innerHTML = notesCache.length
    ? notesCache.map(n => `
      <article class="card">
        <div class="note-title">${escapeHtml(n.title)}</div>
        <div class="note-body">${escapeHtml(n.body)}</div>
        <div class="meta">
          ${dateText(n.created_at)} · ${n.user_id === currentUser.id ? "내가 작성" : "배우자가 작성"}
        </div>
        <div class="actions" style="margin-top:10px">
          <button data-edit="${n.id}">수정</button>
          <button data-delete="${n.id}">삭제</button>
        </div>
      </article>
    `).join("")
    : '<div class="empty"><b>💌</b>첫 번째 메모를 남겨보세요.</div>';

  $("noteList").querySelectorAll("[data-delete]").forEach(b =>
    b.onclick = () => deleteMemory(b.dataset.delete)
  );

  $("noteList").querySelectorAll("[data-edit]").forEach(b =>
    b.onclick = () => editNote(b.dataset.edit)
  );
}

async function editNote(id) {
  const n = notesCache.find(x => x.id === id);
  if (!n) return;

  const title = prompt("메모 제목", n.title || "");
  if (title === null) return;

  const body = prompt("메모 내용", n.body || "");
  if (body === null) return;

  const { error } = await sb
    .from("memories")
    .update({ title, body })
    .eq("id", id);

  if (error) {
    toast(error.message);
  } else {
    toast("메모를 수정했어요.");
    await loadNotes();
  }
}

async function deleteMemory(id) {
  const m = [...notesCache, ...photosCache].find(x => x.id === id);

  if (!m || !confirm("이 기록을 삭제할까요?")) return;

  if (m.storage_path) {
    await sb.storage.from("family-photos").remove([m.storage_path]);
  }

  const { error } = await sb.from("memories").delete().eq("id", id);

  if (error) {
    toast(error.message);
  } else {
    toast("삭제했어요.");
    await refreshAll();
  }
}

async function loadTimeline() {
  if (!familyId) return;

  const { data, error } = await sb
    .from("memories")
    .select("*")
    .eq("family_id", familyId)
    .order("created_at", { ascending: false });

  if (error) {
    toast(error.message);
    return;
  }

  $("timelineList").innerHTML = data?.length
    ? data.map(m => `
      <div class="card">
        <div class="meta">
          ${dateText(m.created_at)} · ${m.kind === "photo" ? "📷 사진" : "💌 메모"}
        </div>
        <b>${escapeHtml(m.title || "우리의 기록")}</b>
        <p class="note-body">${escapeHtml(m.body || "사진이 기록되었어요.")}</p>
      </div>
    `).join("")
    : '<div class="empty"><b>🌱</b>기록이 쌓이면 이곳에 시간순으로 보여요.</div>';
}

function renderRecent() {
  const all = [...notesCache, ...photosCache]
    .sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
    .slice(0, 3);

  $("recentList").innerHTML = all.length
    ? all.map(m => `
      <div class="card">
        <div class="meta">
          ${dateText(m.created_at)} · ${m.kind === "photo" ? "📷 사진" : "💌 메모"}
        </div>
        <b>${escapeHtml(m.title || "우리의 기록")}</b>
        <div class="hint">${escapeHtml(m.body || "가족 사진을 저장했어요.")}</div>
      </div>
    `).join("")
    : '<div class="card empty"><b>🌱</b>아직 기록이 없어요. 오늘의 순간부터 시작해요.</div>';
}


// 페이지 최초 실행
// 인증 상태 변경 이벤트마다 boot()를 반복 실행하지 않도록 제거함
if ("serviceWorker" in navigator) {
  window.addEventListener("load", () =>
    navigator.serviceWorker.register("./sw.js").catch(() => {})
  );
}

boot();