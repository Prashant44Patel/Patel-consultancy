/* Each file starts its own browser. A few at a time: more would overload an office computer and make tests time out. */
export default { test: { maxWorkers: 4, testTimeout: 30000, hookTimeout: 60000 } };
