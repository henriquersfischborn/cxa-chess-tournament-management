import db from "@/lib/db"
import { slugToTitle } from "@/lib/torneio-slug"


export default async function redirectTournment(tournmentName: string) {
    // O segmento chega percent-encoded (o Next não decodifica `params`), então a
    // volta para o título precisa decodificar antes de comparar com o banco.
    const name = slugToTitle(tournmentName)

    const tournment = await db.torneio.findUnique({
        where: {
            title: name
        },
        include: {
            tempo_torneio_time_digitalTotempo: {
                select: {
                    time: true,
                    plus: true
                }
            },
            tempo_torneio_time_analogTotempo: {
                select: {
                    time: true,
                    plus: true
                }
            }
        }
    })
    
    return tournment

}