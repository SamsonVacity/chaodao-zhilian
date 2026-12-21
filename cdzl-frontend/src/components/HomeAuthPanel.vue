<template>
  <dialog ref="glass" class="porthole" :data-tone="theme" aria-labelledby="auth-title"
    :class="{ leaving, accepted }" :aria-busy="busy"
    @cancel.prevent="dismiss" @click.self="dismiss">
    <section class="pane">
      <button type="button" class="close" aria-label="关闭登录面板" :disabled="busy" @click="dismiss">×</button>
      <div class="inner">
        <svg class="orbit" viewBox="0 0 64 64" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2">
          <ellipse cx="32" cy="32" rx="29" ry="12" transform="rotate(-32 32 32)"/>
          <ellipse cx="32" cy="32" rx="29" ry="12" transform="rotate(52 32 32)"/>
          <circle cx="32" cy="32" r="6" fill="currentColor"/><circle cx="56" cy="16" r="3" fill="currentColor"/>
        </svg>
        <p class="brand">超导智联　/　CDZL</p>
        <form :key="step" @submit.prevent="submit" @keydown="caps" @keyup="caps">
          <h2 id="auth-title">{{ step === 'signup' ? '创建账号' : step === 'mfa' ? '两步验证' : title }}</h2>
          <p class="hint">{{ notice || (step === 'signup' ? '使用邀请码加入超导智联' : step === 'mfa' ? '输入验证器动态码或备用码' : '登录后继续你的创作') }}</p>
          <fieldset :disabled="busy">
            <label v-if="step === 'mfa'">动态码或备用码<input v-model.trim="code" autocomplete="one-time-code" required autofocus maxlength="64" /></label>
            <template v-else>
              <label>用户名<input v-model.trim="username" autocomplete="username" required autofocus /></label>
              <label v-if="step === 'signup'">邮箱（选填）<input type="email" autocomplete="email" v-model.trim="email" /></label>
              <label>密码</label>
              <div class="password">
                <input aria-label="密码" v-model="password" :type="visible ? 'text' : 'password'" required
                  :autocomplete="step === 'login' ? 'current-password' : 'new-password'" @blur="capsLock = false" />
                <button type="button" :aria-pressed="visible" @click="visible = !visible">{{ visible ? '隐藏' : '显示' }}</button>
              </div>
              <small v-if="capsLock">大写锁定已开启</small>
              <template v-if="step === 'signup'">
                <label>确认密码<input type="password" v-model="repeat" autocomplete="new-password" required /></label>
                <label>邀请码<input v-model.trim="invite" autocomplete="off" required /></label>
              </template>
            </template>
            <p v-if="error" role="alert">{{ error }}</p>
            <button class="submit" type="submit" aria-live="polite">{{ accepted ? '✓ 登录成功' : busy ? '处理中…' : step === 'signup' ? '注册' : step === 'mfa' ? '确认验证' : '登录' }}</button>
            <button class="swap" type="button" @click="change(step === 'login' ? 'signup' : 'login')">{{ step === 'login' ? '没有账号？注册' : '返回登录' }}</button>
          </fieldset>
        </form>
      </div>
    </section>
  </dialog>
</template>

<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import { useAuthStore } from '@/stores/auth'

defineProps<{ theme: 'light' | 'dark'; title: string }>()
const emit = defineEmits<{ close: []; success: [] }>()
const auth = useAuthStore()
const glass = ref<HTMLDialogElement>()
type Step = 'login' | 'signup' | 'mfa'
const step = ref<Step>('login')
const username = ref(''), email = ref(''), invite = ref('')
const password = ref(''), repeat = ref(''), code = ref('')
const error = ref(''), notice = ref('')
const visible = ref(false), capsLock = ref(false), busy = ref(false)
let challenge = ''
let disposed = false
const leaving = ref(false), accepted = ref(false)
let exitTimer: ReturnType<typeof setTimeout> | undefined
let previousOverflow = ''
function caps(event: KeyboardEvent) { capsLock.value = event.getModifierState('CapsLock') }
function clearPrivate() {
  password.value = repeat.value = code.value = invite.value = challenge = ''
  visible.value = capsLock.value = false
}
function change(to: Step) {
  clearPrivate()
  error.value = notice.value = ''
  step.value = to
  nextTick(() => glass.value?.querySelector<HTMLInputElement>('input')?.focus())
}
function dismiss() {
  if (!busy.value && !leaving.value) exitPanel(false)
}
function exitPanel(success: boolean) {
  if (disposed || leaving.value || accepted.value) return
  accepted.value = success
  clearPrivate()
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  const finish = () => {
    if (disposed) return
    glass.value?.close()
    if (success) emit('success')
    else emit('close')
  }
  const slideOut = () => {
    leaving.value = true
    if (reduce) finish()
    else exitTimer = setTimeout(finish, 280)
  }
  if (success && !reduce) exitTimer = setTimeout(slideOut, 320)
  else slideOut()
}
async function submit() {
  if (busy.value || disposed || leaving.value || accepted.value) return
  error.value = notice.value = ''
  if (!username.value) { error.value = '请填写用户名'; return }
  if (step.value === 'signup') {
    if (username.value.length < 3 || username.value.length > 20) {
      error.value = '用户名长度为 3-20 个字符'
      return
    }
    if (password.value.length < 6) {
      error.value = '密码至少 6 个字符'
      return
    }
    if (invite.value.length < 4) { error.value = '邀请码格式不正确'; return }
  }
  if (step.value === 'signup' && password.value !== repeat.value) { error.value = '两次输入的密码不一致'; return }
  if (step.value === 'signup' && !invite.value) { error.value = '请填写邀请码'; return }
  if (step.value === 'mfa' && !code.value) { error.value = '请填写动态码或备用码'; return }
  busy.value = true
  try {
    if (step.value === 'signup') {
      const ok = await auth.register(username.value, email.value, password.value, invite.value)
      if (disposed) return
      if (!ok) { error.value = '注册未完成，请检查账号、密码和邀请码'; return }
      change('login')
      notice.value = '注册成功，请使用新账号登录'
      return
    }
    if (step.value === 'mfa') {
      const ok = await auth.verifyMfa(challenge, code.value)
      if (disposed) return
      if (!ok) { code.value = ''; error.value = '验证未通过，请重试。若已超时，请返回登录。'; return }
    } else {
      const result = await auth.login(username.value, password.value)
      if (disposed) return
      if (result.mfaRequired && result.mfaToken) {
        change('mfa')
        challenge = result.mfaToken
        return
      }
      if (!result.ok) { error.value = '登录未完成，请检查用户名、密码或网络连接'; return }
    }
    exitPanel(true)
  } catch {
    error.value = '暂时无法连接，请稍后重试'
  } finally { if (!accepted.value) busy.value = false }
}
onMounted(() => {
  previousOverflow = document.body.style.overflow
  document.body.style.overflow = 'hidden'
  glass.value?.showModal()
})
onBeforeUnmount(() => {
  disposed = true
  clearTimeout(exitTimer)
  clearPrivate()
  glass.value?.close()
  document.body.style.overflow = previousOverflow
})
</script>

<style scoped>
.porthole { --ink:#f5f7ff; --soft:#c4cde5; --line:#d4e3ff38; --glass:13 20 45; --sky:#95e8ff; position:fixed; inset:0; padding:0; margin:0; width:100%; height:100dvh; max-width:none; max-height:none; background:transparent; border:none; color:var(--ink); overflow:hidden; }
.porthole[data-tone=light] { --ink:#121c39; --soft:#465777; --line:#344d7e45; --glass:246 249 255; --sky:#165397; color-scheme:light; }
.porthole::backdrop { background:#030a1c55; }
.pane { position:absolute; inset:0 0 0 auto; width:clamp(410px,33.333vw,720px); display:flex; overflow-y:auto; overscroll-behavior:contain; background:rgb(var(--glass) / .95); }
.porthole::before { content:''; position:absolute; inset:0 clamp(410px,33.333vw,720px) 0 auto; width:13vw; background:linear-gradient(90deg,transparent,rgb(var(--glass) / .95)); pointer-events:none; }
@supports (backdrop-filter:blur(10px)) {
  .pane { backdrop-filter:blur(28px) saturate(140%); background:linear-gradient(115deg,rgb(var(--glass) / .69),rgb(var(--glass) / .91)); }
  .porthole::before { background:rgb(var(--glass) / .69); mask-image:linear-gradient(90deg,transparent,black); backdrop-filter:blur(28px) saturate(140%); }
}
.inner { margin:auto; width:min(78%,400px); padding:72px 0 42px; }
.orbit { width:61px; color:var(--sky); filter:drop-shadow(0 0 15px #679dff80); }
.brand { font-size:12px; letter-spacing:.15em; color:var(--soft); margin:10px 0 26px; }
h2 { font-size:clamp(26px,2.3vw,40px); line-height:1.3; margin:0; color:inherit; }
.hint { color:var(--soft); font-size:14px; margin:10px 0 26px; }
fieldset { padding:0; border:none; margin:0; min-width:0; }
label { display:block; font-size:14px; margin-top:16px; }
input { display:block; font:inherit; font-size:16px; margin-top:7px; width:100%; box-sizing:border-box; padding:0 14px; height:48px; background:#8caaf515; border:1px solid var(--line); border-radius:12px; color:inherit; }
input:focus { outline:2px solid var(--sky); outline-offset:1px; box-shadow:0 0 18px #527cff24; }
button { cursor:pointer; border:none; color:inherit; background:none; font:inherit; }
button:disabled { opacity:.65; cursor:wait; }
button:focus-visible { outline:2px solid var(--sky); outline-offset:3px; }
.close { position:absolute; top:18px; right:20px; font-size:28px; width:44px; height:44px; border-radius:50%; }
.close:hover { background:#93adff24; }
.password { position:relative; }
.password input { padding-right:65px; }
.password button { position:absolute; right:8px; inset-block:0; font-size:13px; color:var(--sky); }
.submit,.swap { width:100%; font-size:15px; min-height:46px; }
.submit { margin-top:26px; font-weight:600; color:white; border-radius:13px; background:linear-gradient(110deg,#6345da,#385ace,#006e97); box-shadow:0 10px 32px #344ee537; }
.submit:hover { filter:brightness(1.1); }
.swap { color:var(--sky); margin-top:10px; }
[role=alert],small { font-size:13px; color:#ffada8; margin:12px 0 0; }
[data-tone=light] :is([role=alert],small) { color:#a11c39; }
@media(max-width:1024px) { .pane { width:max(400px,50vw); } .porthole::before { right:max(400px,50vw); } }
@media(max-width:680px) { .pane { width:100%; } .inner { width:84%; } .porthole::before { display:none; } }
.accepted .submit { background:#087860; opacity:1; }
.leaving .pane { pointer-events:none; }
.submit { background-size:160% 100%; transition:background-position .32s ease; }
.submit:hover { background-position:100% 0; }
@media(prefers-reduced-motion:no-preference) {
  .porthole.leaving .pane { animation:depart .28s ease-in both; }
  .porthole.leaving::before,.porthole.leaving::backdrop { animation:fade-away .28s ease both; }
  .pane { animation:slide .44s cubic-bezier(.2,.75,.25,1); }
  .porthole::before,.porthole::backdrop { animation:appear .44s both; }
  .orbit { animation:spin 22s linear infinite; }
  form { animation:lift .36s .1s both; }
  fieldset { animation:lift .36s .2s both; }
}
@keyframes depart { to { transform:translateX(100%); opacity:0; } }
@keyframes fade-away { to { opacity:0; } }
@keyframes slide { from { transform:translateX(100%); opacity:0; } }
@keyframes appear { from { opacity:0; } }
@keyframes lift { from { transform:translateY(12px); opacity:0; } }
@keyframes spin { to { transform:rotate(360deg); } }
</style>
