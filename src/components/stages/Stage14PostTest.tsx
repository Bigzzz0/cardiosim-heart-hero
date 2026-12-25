import { Quiz,type FormProps } from '../../course/Quiz';
import { knowledgeQuestions } from '../../data/knowledgeVersions';
export function Stage14PostTest(props:FormProps){
  return <Quiz {...props} questions={knowledgeQuestions('post', props.round.versions?.knowledge)}/>;
}
