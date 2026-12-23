import {createRoot} from 'react-dom/client'
import {useState} from 'react'
import './style.css'

const steps = [
  ['Новый','Зарегистрирован отклик на вакансию.'],
  ['Скрининг','Рекрутер проверяет резюме и уточняет ожидания кандидата.'],
  ['Интервью','Интервьюер встречается с кандидатом и оставляет оценку.'],
  ['Оффер','Руководитель согласует условия предложения.'],
  ['Принят','Кандидат принял предложение. Подбор завершён.'],
  ['Отказ','Подбор завершён без найма.']
]

function App() {
  const [selected, select] = useState(0)
  return <main>
    <header>◈ &nbsp; Контур найма</header>
    <h1>Этапы отбора</h1>
    <section aria-label="Этапы отклика">
      {steps.map(([label],i)=><button key={label} aria-pressed={selected===i}
        onClick={()=>select(i)}>{label}</button>)}
    </section>
    <article aria-live="polite">
      <h2>{steps[selected][0]}</h2>
      <p>{steps[selected][1]}</p>
      {selected<4 && <button onClick={()=>select(selected+1)}>Далее · {steps[selected+1][0]} →</button>}
      {selected<4 && <button onClick={()=>select(5)}>Отказ</button>}
    </article>
  </main>
}
createRoot(document.getElementById('root')!).render(<App/>)
