<!--
  A value about to be replaced: the old one struck through in red, the new one
  in green. The strike and the arrow say it without the colours ([D-373]).
-->
<script lang="ts">
	interface Props {
		was: string;
		now: string;
	}

	let { was, now }: Props = $props();
</script>

<del class="text-danger line-through decoration-1">{was}</del> →
<ins class="font-demi text-primary-text no-underline">{now}</ins>
