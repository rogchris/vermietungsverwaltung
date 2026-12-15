const tour = document.querySelector("#tour");
const panels = [...tour.querySelectorAll("[data-step]")];
const steps = [...tour.querySelectorAll(".steps li")];
const currency = new Intl.NumberFormat("de-DE", { style: "currency", currency: "EUR" });
const monthlyCharge = 900;
const examplePayment = 600;
let paid = 0;

function showStep(index, focus = true) {
  panels.forEach((panel, position) => {
    panel.hidden = position !== index;
    if (position === index) steps[position].setAttribute("aria-current", "step");
    else steps[position].removeAttribute("aria-current");
  });
  tour.querySelectorAll("[data-paid]").forEach((value) => {
    value.textContent = currency.format(paid);
  });
  tour.querySelectorAll("[data-open]").forEach((value) => {
    value.textContent = currency.format(monthlyCharge - paid);
  });
  if (focus) panels[index].querySelector("h2").focus();
}

tour.querySelectorAll("[data-next]").forEach((button) => {
  button.addEventListener("click", () => showStep(Number(button.dataset.next)));
});
tour.querySelector("#book").addEventListener("click", () => {
  paid = examplePayment;
  showStep(3);
});
tour.querySelector("#reset").addEventListener("click", () => {
  paid = 0;
  showStep(0);
});

tour.hidden = false;
showStep(0, false);
