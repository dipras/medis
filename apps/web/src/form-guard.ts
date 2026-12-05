const textTypes = new Set(["text", "search", "email", "tel", "url", ""]);
const message = "Isian tidak boleh hanya berisi spasi.";

function blankFields(form: HTMLFormElement) {
  return Array.from(
    form.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>(
      "input[required], textarea[required]",
    ),
  ).filter(
    (field) =>
      !field.disabled &&
      (field instanceof HTMLTextAreaElement ||
        textTypes.has(field.getAttribute("type") ?? "")) &&
      field.value !== "" &&
      field.value.trim() === "",
  );
}

export function installFormGuard() {
  window.addEventListener(
    "submit",
    (event) => {
      const form = event.target;
      if (!(form instanceof HTMLFormElement)) return;
      const [first] = blankFields(form);
      if (!first) return;
      event.preventDefault();
      event.stopPropagation();
      first.setCustomValidity(message);
      first.reportValidity();
    },
    true,
  );
  window.addEventListener(
    "input",
    (event) => {
      const field = event.target;
      if (
        (field instanceof HTMLInputElement ||
          field instanceof HTMLTextAreaElement) &&
        field.validationMessage === message
      )
        field.setCustomValidity("");
    },
    true,
  );
}
