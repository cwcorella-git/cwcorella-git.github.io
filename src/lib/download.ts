/** Hand a string to the browser as a file. */
export function download(name: string, text: string) {
	const a = document.createElement('a');
	a.href = URL.createObjectURL(new Blob([text], { type: name.endsWith('.md') ? 'text/markdown' : 'text/csv' }));
	a.download = name;
	a.click();
	setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
