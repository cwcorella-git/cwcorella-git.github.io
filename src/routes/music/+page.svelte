<script lang="ts">
	// Same page as every collection: see MediaBrowser. Only the collection differs.
	import MediaBrowser from '$lib/components/MediaBrowser.svelte';
	import { MUSIC } from '$lib/photos/collections';
	import { musicState } from '$lib/photos/photoState.svelte';
</script>

<MediaBrowser coll={MUSIC} photoState={musicState} />
