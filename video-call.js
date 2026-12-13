// MSD Chat one-to-one video calling add-on
// Load this file with: <script type="module" src="./video-call.js"></script>
import { getApps, initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getAuth, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {
  getDatabase, ref, set, get, update, remove, push, onValue, onChildAdded
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-database.js";

const firebaseConfig = {
  apiKey: "AIzaSyBojogl1g0i2_zXK-B8A29cnIRM5pn3DjY",
  authDomain: "msd-chat-18e3a.firebaseapp.com",
  projectId: "msd-chat-18e3a",
  storageBucket: "msd-chat-18e3a.firebasestorage.app",
  messagingSenderId: "159171434081",
  appId: "1:159171434081:web:9997129ce58a5af47abc20"
};
// Reuse the app initialized by index.html.
const app = getApps().length ? getApps()[0] : initializeApp(firebaseConfig);
const auth = getAuth(app);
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
#msdCallControls{display:flex;justify-content:center;align-items:center;gap:12px;flex-wrap:wrap;padding:16px 12px calc(18px + env(safe-area-inset-bottom))}
#msdCallControls button{border:0;border-radius:999px;min-width:54px;min-height:54px;padding:12px;background:#30364b;color:white;font-size:19px}
#msdCallControls .end{background:#e34255}
#msdCallControls .accept{background:#20a66a}
#msdIncomingActions{display:flex;justify-content:center;gap:20px;padding:18px}
#msdIncomingActions button{border:0;border-radius:999px;padding:16px 22px;color:#fff;font-weight:700}
#msdCallHint{padding:0 20px 12px;text-align:center;color:#aeb5cf;font-size:12px}
`;
document.head.appendChild(style);

const layer = document.createElement("section");
layer.id = "msdCallLayer";
layer.innerHTML = `
  <header id="msdCallTop"><strong id="msdCallName">Video call</strong><div id="msdCallStatus">Connecting…</div></header>
  <div id="msdVideoStage"><video id="msdRemoteVideo" autoplay playsinline></video><video id="msdLocalVideo" autoplay muted playsinline></video></div>
  <div id="msdIncomingActions" hidden><button id="msdAccept" style="background:#20a66a">Accept</button><button id="msdReject" style="background:#e34255">Reject</button></div>
  <div id="msdCallControls">
    <button id="msdMute" title="Mute microphone">🎙️</button>
    <button id="msdCamera" title="Turn camera off">📷</button>
    <button id="msdSwitch" title="Switch camera">🔄</button>
    <button id="msdEnd" class="end" title="End call">☎</button>
  </div>
  <div id="msdCallHint">Keep MSD Chat open while calling. Camera and microphone permissions are required.</div>`;
document.body.appendChild(layer);
const el = id => document.getElementById(id);
let user = null, incomingUnsub = null, callUnsub = null, candidateUnsubs = [];
let pc = null, localStream = null, remoteStream = null, activeCallId = null;
let activeCaller = false, activePeerUid = null, muted = false, cameraOff = false, facing = "user";
let callButton = null, incomingPointerIds = new Set();

function status(s) { el("msdCallStatus").textContent = s; }
function showLayer(name, incoming = false) {
  el("msdCallName").textContent = name || "MSD Chat contact";
  el("msdIncomingActions").hidden = !incoming;
  el("msdCallControls").style.display = incoming ? "none" : "flex";
  layer.classList.add("show");
}
function hideLayer() { layer.classList.remove("show"); }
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

function stopMedia() {
  if (localStream) localStream.getTracks().forEach(t => t.stop());
  localStream = null;
  remoteStream = null;
  el("msdLocalVideo").srcObject = null;
  el("msdRemoteVideo").srcObject = null;
}
function detachListeners() {
  if (callUnsub) callUnsub();
  callUnsub = null;
  candidateUnsubs.forEach(fn => fn());
  candidateUnsubs = [];
}
async function finishCall(finalStatus = "ended", removePointer = true) {
  const id = activeCallId;
  detachListeners();
  if (pc) { try { pc.close(); } catch {} }
  pc = null;
  stopMedia();
  if (id && user) {
    try {
      await update(ref(rtdb, `calls/${id}`), { status: finalStatus, endedAt: Date.now() });
      if (removePointer && activePeerUid) await remove(ref(rtdb, `incomingCalls/${activePeerUid}/${id}`));
    } catch (e) { console.warn("Call cleanup:", e); }
  }
  activeCallId = null;
  activePeerUid = null;
  activeCaller = false;
  muted = false;
  cameraOff = false;
  hideLayer();
  updateCallButton();
}
async function getMedia() {
  if (!navigator.mediaDevices?.getUserMedia) throw new Error("Video calling needs HTTPS and a browser with camera support.");
  return navigator.mediaDevices.getUserMedia({
    audio: true,
    video: { facingMode: facing, width: { ideal: 640 }, height: { ideal: 480 } }
  });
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
  localStream.getTracks().forEach(track => pc.addTrack(track, localStream));
  pc.ontrack = event => {
    event.streams[0]?.getTracks().forEach(track => remoteStream.addTrack(track));
    if (!event.streams[0]) remoteStream.addTrack(event.track);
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
    pc.addIceCandidate(new RTCIceCandidate(snap.val())).catch(e => console.warn("ICE receive:", e));
  });
  candidateUnsubs.push(unsub);
}
async function startCall() {
  if (!user || activeCallId) return;
  const peerUid = selectedContactUid();
  if (!peerUid || peerUid === user.uid) return alert("Open a private chat with an accepted contact first.");
  activePeerUid = peerUid;
  activeCaller = true;
  try {
    showLayer(selectedContactName());
    status("Requesting camera and microphone…");
    localStream = await getMedia();
    el("msdLocalVideo").srcObject = localStream;
    const callRef = push(ref(rtdb, "calls"));
    activeCallId = callRef.key;
    await set(callRef, {
      caller: user.uid, callee: peerUid, status: "ringing", createdAt: Date.now()
    });
    await set(ref(rtdb, `incomingCalls/${peerUid}/${activeCallId}`), {
      caller: user.uid, callerName: user.displayName || user.email || "MSD Chat user", createdAt: Date.now()
    });
    createPeer(activeCallId, true);
    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    await update(callRef, { offer: { type: offer.type, sdp: offer.sdp } });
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
    if (data.status === "rejected") { status("Call declined"); setTimeout(() => finishCall("ended"), 700); return; }
    if (data.status === "ended" || data.status === "missed" || data.status === "failed") {
      status("Call ended"); setTimeout(() => finishCall("ended"), 500); return;
    }
    if (callerSide && data.answer && pc && !pc.currentRemoteDescription) {
      try { await pc.setRemoteDescription(new RTCSessionDescription(data.answer)); status("Connecting…"); }
      catch (e) { console.warn(e); }
    }
  });
}
async function acceptCall(callId, callData) {
  if (!user || activeCallId) return;
  activeCallId = callId;
  activePeerUid = callData.caller;
  activeCaller = false;
  incomingPointerIds.delete(callId);
  try {
    await remove(ref(rtdb, `incomingCalls/${user.uid}/${callId}`));
    status("Requesting camera and microphone…");
    localStream = await getMedia();
    el("msdLocalVideo").srcObject = localStream;
    createPeer(callId, false);
    await pc.setRemoteDescription(new RTCSessionDescription(callData.offer));
    const answer = await pc.createAnswer();
    await pc.setLocalDescription(answer);
    await update(ref(rtdb, `calls/${callId}`), {
      answer: { type: answer.type, sdp: answer.sdp }, status: "accepted", acceptedAt: Date.now()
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
        el("msdAccept").onclick = () => acceptCall(callId, callData);
        el("msdReject").onclick = () => rejectCall(callId);
      } catch (e) {
        console.warn("Incoming call lookup:", e);
        incomingPointerIds.delete(callId);
      }
    }
  });
}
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
