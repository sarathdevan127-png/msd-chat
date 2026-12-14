// MSD Chat one-to-one video calling add-on
// Keep this file beside index.html and load it with:
// <script type="module" src="./video-call.js"></script>

import { getApps, initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getAuth, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { getFirestore, doc, getDoc } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import {
  getDatabase, ref, set, get, update, remove, push, onValue, onChildAdded
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-database.js";

const firebaseConfig = {
  apiKey: "AIzaSyBojogl1g0i2_zXK-BXK8cnIRM5pn3DjY",
  authDomain: "msd-chat-18e3a.firebaseapp.com",
  projectId: "msd-chat-18e3a",
  storageBucket: "msd-chat-18e3a.firebasestorage.app",
  messagingSenderId: "159171434081",
  appId: "1:159171434081:web:9997129ce58a5af47abc20"
};

// Reuse the Firebase app created by index.html.
const app = getApps().length ? getApps()[0] : initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);
const rtdb = getDatabase(app, "https://msd-chat-18e3a-default-rtdb.asia-southeast1.firebasedatabase.app");

const style = document.createElement("style");
style.textContent = `
#msdCallButton{white-space:nowrap}
#msdCallLayer{position:fixed;inset:0;z-index:9999;background:#080b16f5;display:none;flex-direction:column;color:#fff;font-family:system-ui,sans-serif}
#msdCallLayer.show{display:flex}
#msdCallTop{padding:calc(14px + env(safe-area-inset-top)) 16px 12px;text-align:center}
#msdCallStatus{color:#c6c9df;font-size:14px}
#msdVideoStage{position:relative;flex:1;min-height:0;display:grid;place-items:center;padding:12px}
#msdRemoteVideo{width:100%;height:100%;max-height:100%;object-fit:contain;background:#151a2b;border-radius:18px}
#msdLocalVideo{position:absolute;right:22px;bottom:22px;width:clamp(105px,30vw,170px);aspect-ratio:3/4;object-fit:cover;background:#252b40;border:2px solid #fff;border-radius:14px}
#msdRemoteAvatar{position:absolute;inset:12px;display:none;align-items:center;justify-content:center;flex-direction:column;gap:12px;background:radial-gradient(circle at center,#29324b,#101522 70%);border-radius:18px;pointer-events:none}
#msdRemoteAvatar img{width:clamp(112px,34vw,190px);height:clamp(112px,34vw,190px);object-fit:cover;border-radius:50%;border:3px solid #ffffffbb;box-shadow:0 8px 35px #0008}
#msdRemoteAvatar .initial{width:clamp(112px,34vw,190px);height:clamp(112px,34vw,190px);display:grid;place-items:center;border-radius:50%;font-size:64px;font-weight:800;background:linear-gradient(135deg,#8175ff,#20a6a0);border:3px solid #ffffffbb}
#msdRemoteAvatar span{font-size:15px;color:#e5e8f7}
#msdCallControls{display:flex;justify-content:center;align-items:center;gap:10px;flex-wrap:wrap;padding:14px 10px calc(16px + env(safe-area-inset-bottom))}
#msdCallControls button{border:0;border-radius:999px;min-width:52px;min-height:52px;padding:11px;background:#30364b;color:white;font-size:18px}
#msdCallControls .end{background:#e34255}
#msdIncomingActions{display:flex;justify-content:center;gap:20px;padding:18px}
#msdIncomingActions button{border:0;border-radius:999px;padding:16px 22px;color:#fff;font-weight:700}
#msdCallHint{padding:0 20px 12px;text-align:center;color:#aeb5cf;font-size:12px}
#msdMiniCall{position:fixed;z-index:9998;left:12px;right:12px;bottom:calc(12px + env(safe-area-inset-bottom));display:none;align-items:center;gap:10px;padding:10px 12px;border:1px solid #596184;border-radius:16px;background:#171e31f5;color:white;box-shadow:0 8px 30px #0008;font:14px system-ui,sans-serif}
#msdMiniCall.show{display:flex}
#msdMiniCall .mini-info{min-width:0;flex:1}
#msdMiniCall strong,#msdMiniCall small{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#msdMiniCall small{color:#c6c9df}
#msdMiniCall button{border:0;border-radius:12px;padding:9px 12px;background:#343d59;color:white}
#msdMiniCall .mini-end{background:#e34255}
`;
document.head.appendChild(style);

const layer = document.createElement("section");
layer.id = "msdCallLayer";
layer.innerHTML = `
  <header id="msdCallTop"><strong id="msdCallName">Video call</strong><div id="msdCallStatus">Connecting…</div></header>
  <div id="msdVideoStage">
    <video id="msdRemoteVideo" autoplay playsinline></video>
    <div id="msdRemoteAvatar"><div class="initial" id="msdRemoteInitial">M</div><span id="msdRemoteAvatarName">MSD Chat contact</span></div>
    <video id="msdLocalVideo" autoplay muted playsinline></video>
  </div>
  <div id="msdIncomingActions" hidden><button id="msdAccept" style="background:#20a66a">Accept</button><button id="msdReject" style="background:#e34255">Reject</button></div>
  <div id="msdCallControls">
    <button id="msdMinimize" title="Minimize call and return to chat">▁</button>
    <button id="msdMute" title="Mute microphone">🎙️</button>
    <button id="msdCamera" title="Turn camera off">📷</button>
    <button id="msdSwitch" title="Switch camera">🔄</button>
    <button id="msdEnd" class="end" title="End call">☎</button>
  </div>
  <div id="msdCallHint">You can minimize this screen to use MSD Chat while the call continues. Keep the app open for the most reliable call.</div>`;
document.body.appendChild(layer);

const mini = document.createElement("div");
mini.id = "msdMiniCall";
mini.innerHTML = `<div class="mini-info"><strong id="msdMiniName">MSD Chat call</strong><small id="msdMiniStatus">Call connected</small></div><button id="msdRestore">Open call</button><button id="msdMiniEnd" class="mini-end">End</button>`;
document.body.appendChild(mini);

const el = id => document.getElementById(id);
let user = null, incomingUnsub = null, callUnsub = null, candidateUnsubs = [];
let pc = null, localStream = null, remoteStream = null, activeCallId = null;
let activeCaller = false, activePeerUid = null, muted = false, cameraOff = false, facing = "user";
let callButton = null, incomingPointerIds = new Set(), pendingRemoteCandidates = [];
let peerProfile = { displayName: "MSD Chat contact", photoURL: "" };
let callName = "MSD Chat contact";

function status(s) {
  el("msdCallStatus").textContent = s;
  el("msdMiniStatus").textContent = s;
}
function showLayer(name, incoming = false) {
  callName = name || "MSD Chat contact";
  el("msdCallName").textContent = callName;
  el("msdMiniName").textContent = callName;
  el("msdIncomingActions").hidden = !incoming;
  el("msdCallControls").style.display = incoming ? "none" : "flex";
  layer.classList.add("show");
  mini.classList.remove("show");
}
function hideLayer() { layer.classList.remove("show"); }
function minimizeCall() {
  if (!activeCallId) return;
  hideLayer();
  mini.classList.add("show");
}
function restoreCall() {
  if (!activeCallId) return;
  mini.classList.remove("show");
  layer.classList.add("show");
}
function selectedContactUid() {
  const selected = document.querySelector("#chatList .person.selected");
  return selected?.dataset.uid || null;
}
function selectedContactName() {
  return document.getElementById("chatTitle")?.textContent || "MSD Chat contact";
}
function addCallButton() {
  const tools = document.querySelector(".chat-tools");
  if (!tools || el("msdCallButton")) return;
  callButton = document.createElement("button");
  callButton.id = "msdCallButton";
  callButton.className = "secondary";
  callButton.type = "button";
  callButton.title = "Start video call";
  callButton.textContent = "📹";
  callButton.addEventListener("click", startCall);
  tools.insertBefore(callButton, tools.firstChild);
}
function updateCallButton() {
  addCallButton();
  if (callButton) {
    const uid = selectedContactUid();
    callButton.disabled = !user || !uid || uid === user.uid || !!activeCallId;
    callButton.title = uid ? "Start video call" : "Open an accepted contact first";
  }
}
const observer = new MutationObserver(updateCallButton);
observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["class"] });
setInterval(updateCallButton, 1200);

async function loadPeerProfile(uid) {
  peerProfile = { displayName: callName, photoURL: "" };
  try {
    const snap = await getDoc(doc(db, "users", uid));
    if (snap.exists()) {
      const p = snap.data();
      peerProfile = {
        displayName: p.displayName || p.name || callName,
        photoURL: p.photoURL || ""
      };
    }
  } catch (e) { console.warn("Could not load call profile:", e); }
  el("msdRemoteAvatarName").textContent = peerProfile.displayName;
  el("msdRemoteInitial").textContent = (peerProfile.displayName || "M").trim().charAt(0).toUpperCase();
  const avatar = el("msdRemoteAvatar");
  avatar.querySelector("img")?.remove();
  if (peerProfile.photoURL) {
    const img = document.createElement("img");
    img.src = peerProfile.photoURL;
    img.alt = "";
    img.onerror = () => { img.remove(); el("msdRemoteInitial").style.display = "grid"; };
    avatar.insertBefore(img, el("msdRemoteAvatarName"));
    el("msdRemoteInitial").style.display = "none";
  } else {
    el("msdRemoteInitial").style.display = "grid";
  }
}
function showRemoteAvatar(show) {
  el("msdRemoteAvatar").style.display = show ? "flex" : "none";
  el("msdRemoteVideo").style.visibility = show ? "hidden" : "visible";
}
function stopMedia() {
  if (localStream) localStream.getTracks().forEach(t => t.stop());
  localStream = null;
  remoteStream = null;
  el("msdLocalVideo").srcObject = null;
  el("msdRemoteVideo").srcObject = null;
  showRemoteAvatar(true);
}
function detachListeners() {
  if (callUnsub) callUnsub();
  callUnsub = null;
  candidateUnsubs.forEach(fn => fn());
  candidateUnsubs = [];
}
async function finishCall(finalStatus = "ended", removePointer = true) {
  const id = activeCallId;
  const peer = activePeerUid;
  detachListeners();
  if (pc) { try { pc.close(); } catch {} }
  pc = null;
  pendingRemoteCandidates = [];
  stopMedia();
  if (id && user) {
    try {
      await update(ref(rtdb, `calls/${id}`), { status: finalStatus, endedAt: Date.now() });
      if (removePointer && peer) await remove(ref(rtdb, `incomingCalls/${peer}/${id}`));
      if (user.uid) await remove(ref(rtdb, `incomingCalls/${user.uid}/${id}`));
    } catch (e) { console.warn("Call cleanup:", e); }
  }
  activeCallId = null;
  activePeerUid = null;
  activeCaller = false;
  muted = false;
  cameraOff = false;
  hideLayer();
  mini.classList.remove("show");
  updateCallButton();
}
async function getMedia() {
  if (!navigator.mediaDevices?.getUserMedia) throw new Error("Video calling needs HTTPS and a browser with camera support.");
  return navigator.mediaDevices.getUserMedia({
    audio: true,
    video: { facingMode: facing, width: { ideal: 640 }, height: { ideal: 480 } }
  });
}
async function flushRemoteCandidates() {
  if (!pc?.remoteDescription) return;
  const queued = pendingRemoteCandidates.splice(0);
  for (const candidate of queued) {
    try { await pc.addIceCandidate(new RTCIceCandidate(candidate)); }
    catch (e) { console.warn("Queued ICE candidate:", e); }
  }
}
function createPeer(callId, callerSide) {
  pc = new RTCPeerConnection({
    iceServers: [
      { urls: "stun:stun.l.google.com:19302" },
      { urls: "stun:stun1.l.google.com:19302" }
    ]
  });
  remoteStream = new MediaStream();
  el("msdRemoteVideo").srcObject = remoteStream;
  showRemoteAvatar(true);
  localStream.getTracks().forEach(track => pc.addTrack(track, localStream));
  pc.ontrack = event => {
    const tracks = event.streams[0]?.getTracks() || [event.track];
    tracks.forEach(track => {
      if (!remoteStream.getTracks().some(t => t.id === track.id)) remoteStream.addTrack(track);
      if (track.kind === "video") {
        track.onmute = () => showRemoteAvatar(true);
        track.onunmute = () => showRemoteAvatar(false);
        showRemoteAvatar(track.muted || track.readyState !== "live");
      }
    });
    el("msdRemoteVideo").play?.().catch(() => {});
  };
  pc.onconnectionstatechange = () => {
    if (!pc) return;
    if (pc.connectionState === "connected") status("Connected");
    else if (pc.connectionState === "connecting") status("Connecting…");
    else if (pc.connectionState === "disconnected") status("Connection interrupted…");
    else if (pc.connectionState === "failed") status("Connection failed. Try calling again.");
  };
  const ownPath = callerSide ? "callerCandidates" : "calleeCandidates";
  const otherPath = callerSide ? "calleeCandidates" : "callerCandidates";
  pc.onicecandidate = async event => {
    if (!event.candidate) return;
    try { await set(push(ref(rtdb, `calls/${callId}/${ownPath}`)), event.candidate.toJSON()); }
    catch (e) { console.warn("ICE send failed:", e); }
  };
  const otherCandidates = ref(rtdb, `calls/${callId}/${otherPath}`);
  const unsub = onChildAdded(otherCandidates, snap => {
    if (!pc || !snap.exists()) return;
    const candidate = snap.val();
    if (!pc.remoteDescription) pendingRemoteCandidates.push(candidate);
    else pc.addIceCandidate(new RTCIceCandidate(candidate)).catch(e => console.warn("ICE receive:", e));
  });
  candidateUnsubs.push(unsub);
}
async function startCall() {
  if (!user || activeCallId) return;
  const peerUid = selectedContactUid();
  if (!peerUid || peerUid === user.uid) return alert("Open a private chat with an accepted contact first.");
  activePeerUid = peerUid;
  activeCaller = true;
  callName = selectedContactName();
  try {
    showLayer(callName);
    status("Requesting camera and microphone…");
    await loadPeerProfile(peerUid);
    localStream = await getMedia();
    el("msdLocalVideo").srcObject = localStream;
    const callRef = push(ref(rtdb, "calls"));
    activeCallId = callRef.key;
    await set(callRef, {
      caller: user.uid, callee: peerUid, status: "preparing", createdAt: Date.now()
    });
    createPeer(activeCallId, true);
    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    // Save a complete offer before notifying the callee. This prevents offer:null.
    await update(callRef, {
      offer: { type: pc.localDescription.type, sdp: pc.localDescription.sdp },
      status: "ringing"
    });
    await set(ref(rtdb, `incomingCalls/${peerUid}/${activeCallId}`), {
      caller: user.uid,
      callerName: user.displayName || user.email || "MSD Chat user",
      createdAt: Date.now()
    });
    status("Calling…");
    watchCall(activeCallId, true);
  } catch (e) {
    alert(e?.message || "Could not start the video call.");
    await finishCall("failed");
  }
}
function watchCall(callId, callerSide) {
  callUnsub = onValue(ref(rtdb, `calls/${callId}`), async snap => {
    const data = snap.val();
    if (!data) return;
    // Camera-off state is signalled through RTDB because disabled WebRTC tracks
    // do not consistently emit a remote "mute" event on every browser.
    const peerCameraOff = callerSide ? data.calleeCameraOff : data.callerCameraOff;
    if (typeof peerCameraOff === "boolean") showRemoteAvatar(peerCameraOff);
    if (data.status === "rejected") { status("Call declined"); setTimeout(() => finishCall("ended"), 700); return; }
    if (data.status === "ended" || data.status === "missed" || data.status === "failed") {
      status("Call ended"); setTimeout(() => finishCall("ended"), 500); return;
    }
    if (callerSide && data.answer && pc && !pc.currentRemoteDescription) {
      try {
        await pc.setRemoteDescription(new RTCSessionDescription(data.answer));
        await flushRemoteCandidates();
        status("Connecting…");
      } catch (e) { console.warn("Applying call answer:", e); status("Could not connect. Try again."); }
    }
  });
}
async function acceptCall(callId) {
  if (!user || activeCallId) return;
  activeCallId = callId;
  try {
    // Always fetch the newest call record; never trust the old incoming snapshot.
    const latestSnap = await get(ref(rtdb, `calls/${callId}`));
    const callData = latestSnap.val();
    if (!callData || callData.callee !== user.uid || !callData.offer?.type || !callData.offer?.sdp || callData.status !== "ringing") {
      throw new Error("The call offer is not ready. Ask the caller to call again.");
    }
    activePeerUid = callData.caller;
    incomingPointerIds.delete(callId);
    callName = callData.callerName || "Incoming video call";
    showLayer(callName);
    await remove(ref(rtdb, `incomingCalls/${user.uid}/${callId}`));
    await loadPeerProfile(callData.caller);
    status("Requesting camera and microphone…");
    localStream = await getMedia();
    el("msdLocalVideo").srcObject = localStream;
    createPeer(callId, false);
    await pc.setRemoteDescription(new RTCSessionDescription(callData.offer));
    await flushRemoteCandidates();
    const answer = await pc.createAnswer();
    await pc.setLocalDescription(answer);
    await update(ref(rtdb, `calls/${callId}`), {
      answer: { type: pc.localDescription.type, sdp: pc.localDescription.sdp },
      status: "accepted",
      acceptedAt: Date.now()
    });
    el("msdIncomingActions").hidden = true;
    el("msdCallControls").style.display = "flex";
    status("Connecting…");
    watchCall(callId, false);
  } catch (e) {
    alert(e?.message || "Could not accept the call.");
    await finishCall("failed", false);
  }
}
async function rejectCall(callId) {
  try {
    await update(ref(rtdb, `calls/${callId}`), { status: "rejected", endedAt: Date.now() });
    await remove(ref(rtdb, `incomingCalls/${user.uid}/${callId}`));
  } catch (e) { console.warn(e); }
  incomingPointerIds.delete(callId);
  hideLayer();
}
function listenForIncoming() {
  if (incomingUnsub) incomingUnsub();
  incomingUnsub = onValue(ref(rtdb, `incomingCalls/${user.uid}`), async snap => {
    const entries = snap.val() || {};
    for (const [callId, pointer] of Object.entries(entries)) {
      if (incomingPointerIds.has(callId) || activeCallId) continue;
      incomingPointerIds.add(callId);
      try {
        const callSnap = await get(ref(rtdb, `calls/${callId}`));
        const callData = callSnap.val();
        if (!callData || callData.status !== "ringing" || callData.callee !== user.uid) {
          await remove(ref(rtdb, `incomingCalls/${user.uid}/${callId}`));
          incomingPointerIds.delete(callId);
          continue;
        }
        showLayer(pointer.callerName || "Incoming video call", true);
        status("Incoming video call…");
        el("msdAccept").onclick = () => acceptCall(callId);
        el("msdReject").onclick = () => rejectCall(callId);
      } catch (e) {
        console.warn("Incoming call lookup:", e);
        incomingPointerIds.delete(callId);
      }
    }
  });
}

el("msdMinimize").onclick = minimizeCall;
el("msdRestore").onclick = restoreCall;
el("msdMiniEnd").onclick = () => finishCall("ended");
el("msdEnd").onclick = () => finishCall("ended");
el("msdMute").onclick = () => {
  if (!localStream) return;
  muted = !muted;
  localStream.getAudioTracks().forEach(t => t.enabled = !muted);
  el("msdMute").textContent = muted ? "🔇" : "🎙️";
};
el("msdCamera").onclick = () => {
  if (!localStream) return;
  cameraOff = !cameraOff;
  localStream.getVideoTracks().forEach(t => t.enabled = !cameraOff);
  el("msdCamera").textContent = cameraOff ? "🚫" : "📷";
  // Explicitly tell the other participant to show our profile photo.
  if (activeCallId && user) {
    const ownField = activeCaller ? "callerCameraOff" : "calleeCameraOff";
    update(ref(rtdb, `calls/${activeCallId}`), { [ownField]: cameraOff }).catch(e => console.warn("Camera state update:", e));
  }
};
el("msdSwitch").onclick = async () => {
  if (!localStream) return;
  const nextFacing = facing === "user" ? "environment" : "user";
  try {
    const replacement = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { exact: nextFacing } }, audio: false });
    const newTrack = replacement.getVideoTracks()[0];
    const sender = pc?.getSenders().find(s => s.track?.kind === "video");
    if (sender) await sender.replaceTrack(newTrack);
    const oldTrack = localStream.getVideoTracks()[0];
    if (oldTrack) { localStream.removeTrack(oldTrack); oldTrack.stop(); }
    localStream.addTrack(newTrack);
    el("msdLocalVideo").srcObject = localStream;
    facing = nextFacing;
  } catch (e) { alert("Could not switch camera on this device."); }
};

onAuthStateChanged(auth, u => {
  user = u;
  if (incomingUnsub) incomingUnsub();
  incomingUnsub = null;
  incomingPointerIds.clear();
  if (!u) {
    if (activeCallId) finishCall("ended");
    return;
  }
  listenForIncoming();
  updateCallButton();
});
