import { describe, it, expect } from 'vitest';
import {
	emptyAssignments, assign, unassign, removeProject, projectsFor, inProject,
	parseAssignments, serializeAssignments
} from './assignments';

describe('assignments', () => {
	it('assign creates the project and is idempotent', () => {
		let a = assign(emptyAssignments(), 'x', ' Game  jam ');
		a = assign(a, 'x', 'Game jam');
		expect(a.projects).toEqual(['Game jam']);
		expect(projectsFor(a, 'x')).toEqual(['Game jam']);
	});
	it('ignores an empty project name', () => {
		const a = emptyAssignments();
		expect(assign(a, 'x', '   ')).toBe(a);
	});
	it('unassign keeps the project, drops an empty entry', () => {
		const a = unassign(assign(emptyAssignments(), 'x', 'P'), 'x', 'P');
		expect(a.projects).toEqual(['P']);
		expect(a.byId).toEqual({});
	});
	it('removeProject clears every assignment to it', () => {
		let a = assign(assign(emptyAssignments(), 'x', 'P'), 'y', 'Q');
		a = assign(a, 'y', 'P');
		a = removeProject(a, 'P');
		expect(a.projects).toEqual(['Q']);
		expect(a.byId).toEqual({ y: ['Q'] });
	});
	it('inProject filters, and empty keeps all', () => {
		const a = assign(emptyAssignments(), 'x', 'P');
		const items = [{ id: 'x' }, { id: 'y' }];
		expect(inProject(a, items, 'P')).toEqual([{ id: 'x' }]);
		expect(inProject(a, items, '')).toEqual(items);
	});
	it('round-trips, and repairs garbage without throwing', () => {
		const a = assign(emptyAssignments(), 'x', 'P');
		expect(parseAssignments(serializeAssignments(a))).toEqual(a);
		expect(parseAssignments('not json')).toEqual(emptyAssignments());
		expect(parseAssignments('{"projects":["A"],"byId":{"x":["A","Gone",5]}}').byId).toEqual({ x: ['A'] });
	});
});
