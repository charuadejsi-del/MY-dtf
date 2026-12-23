<script>
  import { t as _t } from '../lib/i18n.js';
  import { STATUS } from '../lib/fmt.js';
  export let status; export let pending=false;
  $: s = pending&&!['rejected','cancelled','delivered'].includes(status)?[_t('بانتظار تأكيد الورشة — سنتصل بك'),'orange']:STATUS[status] || [status, 'blue'];
</script>
<span class="chip c-{s[1]}">{s[0]}</span>
