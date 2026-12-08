<script>export let bins=null;export let large=false;</script>
{#if bins?.required}<div class:large class="location" class:green={bins.green?.length>0} class:red={!bins.green?.length}>
{#if bins.green?.length}🟩 الصندوق الأخضر {bins.green.join('، ')}{:else if bins.red?.length}🟥 أغراض الزبون في الصندوق الأحمر {bins.red.join('، ')}{:else}بانتظار تخصيص صندوق{/if}
</div>{/if}
<style>.location{font-weight:700;padding:5px 0}.large{font-size:clamp(20px,3vw,34px);border:1px solid currentColor;padding:12px;border-radius:9px;margin:8px 0}.green{color:#49c783}.red{color:#ff8585}</style>