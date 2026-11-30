<script lang="ts">
	// Same page as every collection: see MediaBrowser. Only the collection differs.
	import MediaBrowser from '$lib/components/MediaBrowser.svelte';
	import { MEMES } from '$lib/photos/collections';
	import { memeState } from '$lib/photos/photoState.svelte';
</script>

<MediaBrowser coll={MEMES} photoState={memeState} />
