import { useForm, useStore } from "@tanstack/react-form";
import type { ChangeEvent, FormEvent, ReactNode } from "react";
import { useCallback, useMemo, useState } from "react";
import type { z } from "zod";

export type FieldPath<T extends Record<string, unknown>> = Extract<
	keyof T,
	string
>;

type FieldErrorMap<T extends Record<string, unknown>> = Partial<
	Record<FieldPath<T>, { message: string; type?: string }>
>;

export function useTanStackZodForm<T extends Record<string, unknown>>(options: {
	schema: z.ZodType<T>;
	defaultValues: T;
}) {
	const [errors, setErrors] = useState<FieldErrorMap<T>>({});
	const [isSubmitting, setIsSubmitting] = useState(false);

	const form = useForm({
		defaultValues: options.defaultValues,
	});

	const values = useStore(form.store, (state) => state.values as T);

	const getValues = useCallback(
		<K extends FieldPath<T>>(name?: K): K extends undefined ? T : T[K] => {
			const current = form.state.values as T;
			if (name === undefined) {
				return current as K extends undefined ? T : T[K];
			}
			return current[name] as K extends undefined ? T : T[K];
		},
		[form],
	);

	const setValue = useCallback(
		<K extends FieldPath<T>>(
			name: K,
			value: T[K],
			_opts?: { shouldValidate?: boolean; shouldDirty?: boolean },
		) => {
			form.setFieldValue(name as never, value as never);
		},
		[form],
	);

	const setError = useCallback(
		(
			name: FieldPath<T>,
			err: { type?: string; message?: string },
		) => {
			setErrors((prev) => ({
				...prev,
				[name]: { type: err.type, message: err.message || "Invalid value" },
			}));
		},
		[],
	);

	const clearErrors = useCallback((name?: FieldPath<T>) => {
		if (!name) {
			setErrors({});
			return;
		}
		setErrors((prev) => {
			if (!(name in prev)) return prev;
			const next = { ...prev };
			delete next[name];
			return next;
		});
	}, []);

	const reset = useCallback(
		(nextValues?: T) => {
			form.reset(nextValues ?? options.defaultValues);
			setErrors({});
		},
		[form, options.defaultValues],
	);

	const watch = useCallback(
		<K extends FieldPath<T>>(name: K): T[K] => values[name],
		[values],
	);

	const register = useCallback(
		<K extends FieldPath<T>>(
			name: K,
			opts?: { onChange?: (e: ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => void },
		) => ({
			name,
			value: (values[name] ?? "") as string,
			onChange: (
				e: ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>,
			) => {
				form.setFieldValue(name as never, e.target.value as never);
				opts?.onChange?.(e);
			},
			onBlur: () => {
				// Keep TanStack Form field touched state synced
			},
		}),
		[form, values],
	);

	const handleSubmit = useCallback(
		(onValid: (data: T) => void | Promise<void>) =>
			async (event?: FormEvent) => {
				event?.preventDefault();
				const current = form.state.values as T;
				const parsed = options.schema.safeParse(current);
				if (!parsed.success) {
					const fieldErrs: FieldErrorMap<T> = {};
					for (const issue of parsed.error.issues) {
						const key = issue.path[0];
						if (typeof key === "string" && !fieldErrs[key as FieldPath<T>]) {
							fieldErrs[key as FieldPath<T>] = {
								type: "validation",
								message: issue.message,
							};
						}
					}
					setErrors(fieldErrs);
					return;
				}
				setErrors({});
				setIsSubmitting(true);
				try {
					await onValid(parsed.data);
				} finally {
					setIsSubmitting(false);
				}
			},
		[form, options.schema],
	);

	const control = useMemo(
		() => ({
			values,
			setValue,
		}),
		[setValue, values],
	);

	return {
		form,
		control,
		getValues,
		handleSubmit,
		register,
		reset,
		setError,
		clearErrors,
		setValue,
		watch,
		formState: {
			errors,
			isSubmitting,
		},
	};
}

export function FieldController<
	T extends Record<string, unknown>,
	K extends FieldPath<T>,
>({
	control,
	name,
	render,
}: {
	control: {
		values: T;
		setValue: <P extends FieldPath<T>>(name: P, value: T[P]) => void;
	};
	name: K;
	render: (args: {
		field: {
			name: K;
			value: T[K];
			onChange: (value: T[K]) => void;
			onBlur: () => void;
		};
	}) => ReactNode;
}) {
	return (
		<>
			{render({
				field: {
					name,
					value: control.values[name],
					onChange: (value) => control.setValue(name, value),
					onBlur: () => {},
				},
			})}
		</>
	);
}
