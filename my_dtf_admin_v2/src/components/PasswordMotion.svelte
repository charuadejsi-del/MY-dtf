<script>
 import {motionLifetime} from '../lib/passwordMotionController.js';
</script>
<div class="password-motion" use:motionLifetime><div class="field"><slot /></div></div>
<style>
 .password-motion{position:relative}
 .field{width:100%}
</style>
