import './unique.css'
import './responsive.css'
import AddTournmentForm from './form/form'
import getTimes from './getTimes'
import { requireAdminPage } from '@/lib/auth-page'


export default async function AddTournment() {

    // Rota administrativa: a guarda relê o banco e vem antes de qualquer
    // consulta. O `proxy.ts` só enxerga a flag `admin` do JWT. Sem permissão o
    // usuário vai para a home, sem estourar a tela de erro do Next.
    await requireAdminPage()

    const times = await getTimes()
    
    return (
        <>
            <AddTournmentForm times={times}/>
        </>
    )
}