<script lang="ts">
	// Same page as every collection: see MediaBrowser. Only the collection differs.
	import MediaBrowser from '$lib/components/MediaBrowser.svelte';
	import { AVATARS } from '$lib/photos/collections';
	import { avatarState } from '$lib/photos/photoState.svelte';
</script>

<MediaBrowser coll={AVATARS} photoState={avatarState} />
