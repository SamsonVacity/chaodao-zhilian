<template>
  <div class="starfield-view">
    <StarfieldUniverse />
  </div>
</template>

<script setup lang="ts">
import StarfieldUniverse from '@/components/starfield/StarfieldUniverse.vue'
</script>

<style lang="scss" scoped>
.starfield-view {
  position: fixed;
  top: 0;
  left: 0;
  width: 100vw;
  height: 100vh;
  overflow: hidden;
}
</style>
