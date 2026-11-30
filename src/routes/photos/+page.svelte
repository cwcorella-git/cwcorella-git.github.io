<script lang="ts">
	// Same page as every collection: see MediaBrowser. Only the collection differs.
	import MediaBrowser from '$lib/components/MediaBrowser.svelte';
	import { PHOTOS } from '$lib/photos/collections';
	import { photoState } from '$lib/photos/photoState.svelte';
</script>

<MediaBrowser coll={PHOTOS} photoState={photoState} />
